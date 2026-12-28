"use server";

import { addDays } from "date-fns";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { sendSpaceNoticeEmail } from "@/lib/email/ses";
import { logError, logWarn, withErrorScope } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkMoneyOutCode, type MoneyOutConfirmation } from "../onlinePayments/moneyOutCode";
import { readSubaccountKey } from "../onlinePayments/subaccountKeyStore";
import { endPlanForDeletion } from "../server/subscriptionPlan";
import { recordServerAudit, userActor } from "../server/systemAudit";
import { requireSameOrganization, requireSpaceOwner } from "../server/tenant";
import { resolveAppBaseUrl } from "../users/userActionsShared";

/**
 * Excluir o espaco (Zona de perigo etapa 3, 14/12/2026, doc product/24 §8.3).
 * O dono confirma com o nome do espaco e o codigo; o espaco fica 30 dias com a
 * exclusao agendada: ninguem da equipe entra, as rotinas diarias e os links
 * publicos param e a renovacao do plano pago para. O dono entra e so desfaz ou
 * baixa os dados. Depois dos 30 dias a equipe do GestaraHub conclui no painel.
 */

/** Dias para desfazer (decidido em 14/12/2026). */
const DELETION_GRACE_DAYS = 30;

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export interface SpaceDeletionCheck {
  spaceName: string;
  /** Plano pago que deixa de renovar (vale ate o fim do periodo, sem reembolso). */
  paidPlan: { label: string; renewsOn?: string } | null;
  /** A partir de quando a equipe exclui de vez, se o pedido for hoje. */
  purgeAfter: string;
  blockedReason?: string;
}

const TIER_LABEL: Record<string, string> = { pro: "Pro", scale: "Expansão" };

async function loadOrg(admin: Admin, organizationId: string) {
  const [{ data }, key] = await Promise.all([
    admin.from("organizations").select("name, status, settings, subscription").eq("id", organizationId).maybeSingle(),
    readSubaccountKey(admin, organizationId),
  ]);
  return data ? { ...data, hasGatewayKey: Boolean(key) } : null;
}

function checkFrom(org: NonNullable<Awaited<ReturnType<typeof loadOrg>>>): SpaceDeletionCheck {
  const settings = (org.settings ?? {}) as { onlinePayments?: { closure?: { status?: string } } };
  const subscription = (org.subscription ?? {}) as { tier?: string; renewsOn?: string; scheduledChange?: { tier?: string } };
  const paid = subscription.tier && subscription.tier !== "free";
  const openAccount = org.hasGatewayKey && !settings.onlinePayments?.closure;
  return {
    spaceName: String(org.name ?? ""),
    paidPlan: paid ? { label: TIER_LABEL[subscription.tier!] ?? subscription.tier!, renewsOn: subscription.renewsOn } : null,
    purgeAfter: addDays(new Date(), DELETION_GRACE_DAYS).toISOString(),
    blockedReason: openAccount
      ? "Encerre antes a conta de recebimento, aqui na Zona de perigo."
      : org.status !== "active"
        ? "Este espaço não está ativo."
        : undefined,
  };
}

/** O que a tela mostra antes de excluir. */
export async function getSpaceDeletionCheckAction(organizationId: string): Promise<SpaceDeletionCheck> {
  return withErrorScope(async () => {
    await requireSameOrganization(organizationId, { profiles: ["owner"] });
    const org = await loadOrg(createSupabaseAdminClient(), organizationId);
    if (!org) throw new Error("Espaço não encontrado.");
    return checkFrom(org);
  });
}

export type SpaceDeletionResult = { success: true } | { success: false; error: string; codeError?: boolean };

function sameName(a: string, b: string): boolean {
  const norm = (v: string) => v.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  return norm(a) === norm(b);
}

/** Agenda a exclusao. A sessao segue: o dono passa a ver so a tela da exclusao. */
export async function scheduleSpaceDeletionAction(
  organizationId: string,
  confirmName: string,
  confirmation?: MoneyOutConfirmation,
): Promise<SpaceDeletionResult> {
  return withErrorScope(async () => {
    const ctx = await requireSameOrganization(organizationId, { profiles: ["owner"] });
    const admin = createSupabaseAdminClient();
    try {
      const org = await loadOrg(admin, organizationId);
      if (!org) return { success: false, error: "Espaço não encontrado." };
      const check = checkFrom(org);
      if (check.blockedReason) return { success: false, error: check.blockedReason };
      if (!sameName(confirmName, check.spaceName)) {
        return { success: false, error: "Digite o nome do espaço como está acima." };
      }
      const codeError = await checkMoneyOutCode(confirmation);
      if (codeError) return { success: false, error: codeError, codeError: true };

      const actor = await userActor(admin, ctx);
      // Renovacao do plano: para agora (sem reembolso). Falhou, nada muda.
      try {
        await endPlanForDeletion(admin, organizationId, { actor });
      } catch (err) {
        logError("[spaceDeletion] Renovação do plano não cancelada:", err);
        return { success: false, error: getErrorMessage(err, "Não foi possível cancelar a renovação do plano. Tente de novo.") };
      }

      const requestedAt = new Date();
      const purgeAfter = addDays(requestedAt, DELETION_GRACE_DAYS);
      const { error } = await admin
        .from("organizations")
        .update({
          status: "deletion_scheduled",
          deletion_requested_at: requestedAt.toISOString(),
          deletion_purge_after: purgeAfter.toISOString(),
          deletion_requested_by: { userId: ctx.userId, name: actor.name },
        })
        .eq("id", organizationId)
        .eq("status", "active");
      if (error) {
        logError("[spaceDeletion] Exclusão não agendada:", error);
        return { success: false, error: "Não foi possível agendar a exclusão. Tente de novo." };
      }
      // Convites em aberto: ninguem entra mais por eles.
      await admin.from("organization_invitations").update({ status: "revoked" }).eq("organization_id", organizationId).eq("status", "pending");

      await recordServerAudit(admin, {
        organizationId,
        actor,
        action: "updated",
        target: { type: "settings", id: organizationId, label: "Exclusão do espaço" },
        predicate: `pediu a exclusão do espaço (desfazer até ${ddmmyyyy(purgeAfter)})`,
        security: true,
      });
      await notifyOwners(admin, organizationId, {
        title: `Exclusão do espaço agendada para ${ddmmyyyy(purgeAfter)}`,
        text: `${actor.name} pediu a exclusão de ${check.spaceName}. Até ${ddmmyyyy(purgeAfter)}, dá para desfazer ou baixar os dados.`,
        actionLabel: "Abrir o GestaraHub",
      });
      return { success: true };
    } catch (err) {
      logError("[spaceDeletion] Erro ao agendar a exclusão:", err);
      return { success: false, error: "Não foi possível agendar a exclusão. Tente de novo." };
    }
  });
}

/** "Desfazer exclusão": o espaco volta como estava (a renovacao do plano segue parada). */
export async function cancelSpaceDeletionAction(): Promise<SpaceDeletionResult> {
  return withErrorScope(async () => {
    const owner = await requireSpaceOwner();
    if (owner.organizationStatus !== "deletion_scheduled") return { success: false, error: "Este espaço não tem exclusão agendada." };
    const admin = createSupabaseAdminClient();
    try {
      const { error } = await admin
        .from("organizations")
        .update({ status: "active", deletion_requested_at: null, deletion_purge_after: null, deletion_requested_by: null })
        .eq("id", owner.organizationId)
        .eq("status", "deletion_scheduled");
      if (error) {
        logError("[spaceDeletion] Exclusão não desfeita:", error);
        return { success: false, error: "Não foi possível desfazer agora. Tente de novo." };
      }
      const actor = await userActor(admin, { organizationId: owner.organizationId, userId: owner.userId, profile: "owner" });
      await recordServerAudit(admin, {
        organizationId: owner.organizationId,
        actor,
        action: "updated",
        target: { type: "settings", id: owner.organizationId, label: "Exclusão do espaço" },
        predicate: "desfez a exclusão do espaço",
        security: true,
      });
      return { success: true };
    } catch (err) {
      logError("[spaceDeletion] Erro ao desfazer a exclusão:", err);
      return { success: false, error: "Não foi possível desfazer agora. Tente de novo." };
    }
  });
}

function ddmmyyyy(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

/** Avisa os proprietarios ativos. Falha no envio nao desfaz o pedido. */
async function notifyOwners(admin: Admin, organizationId: string, notice: { title: string; text: string; actionLabel: string }) {
  try {
    const { data: owners } = await admin
      .from("users")
      .select("name, email")
      .eq("organization_id", organizationId)
      .eq("profile", "owner")
      .eq("status", "active");
    const baseUrl = await resolveAppBaseUrl();
    for (const owner of owners ?? []) {
      if (!owner.email) continue;
      const sent = await sendSpaceNoticeEmail({
        organizationId,
        toEmail: String(owner.email),
        toName: String(owner.name ?? ""),
        title: notice.title,
        text: notice.text,
        actionLabel: notice.actionLabel,
        actionUrl: `${baseUrl}/login`,
      });
      if (!sent.ok) logWarn("[spaceDeletion] Aviso ao dono não enviado:", sent.error);
    }
  } catch (err) {
    logError("[spaceDeletion] Aviso aos donos falhou:", err);
  }
}
