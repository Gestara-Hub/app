"use server";

import { cookies } from "next/headers";
import { sendSpaceNoticeEmail } from "@/lib/email/ses";
import { logError, logWarn, withErrorScope } from "@/lib/log";
import { SESSION_COOKIE } from "@/lib/session";
import { SUBSCRIPTION_COOKIE } from "@/lib/subscription";
import { forgetCurrentSessionVerification } from "@/lib/security/second-factor";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserProfile } from "@gestarahub/contracts";
import { recordServerAudit } from "../server/systemAudit";
import { requireTenant } from "../server/tenant";
import { resolveAppBaseUrl } from "./userActionsShared";

/**
 * "Remover meu acesso" (Zona de perigo etapa 2, 14/12/2026, doc product/24
 * §8.2): a propria pessoa tira o acesso dela ao espaco. O usuario fica inativo
 * (o historico e da Auditoria continuam com o nome), os donos sao avisados por
 * e-mail e, se o login nao entra em nenhum outro espaco, o login e excluido
 * (direito de exclusao da LGPD). O dono so sai se houver outro dono ativo.
 */

/** Palavra que a pessoa digita para confirmar (a tela mostra a mesma). */
const LEAVE_CONFIRM_WORD = "REMOVER";

export interface LeaveSpaceInfo {
  spaceName: string;
  /** O login segue em outro espaco: so o acesso a este sai. */
  hasOtherSpaces: boolean;
  /** Motivo que impede sair (ex.: unico dono). */
  blockedReason?: string;
}

type Admin = ReturnType<typeof createSupabaseAdminClient>;

async function loadState(admin: Admin, organizationId: string, userId: string, profile: UserProfile) {
  const [{ data: org }, { data: me }] = await Promise.all([
    admin.from("organizations").select("name").eq("id", organizationId).maybeSingle(),
    admin.from("users").select("name, email, auth_user_id").eq("id", userId).eq("organization_id", organizationId).maybeSingle(),
  ]);
  const authUserId = (me?.auth_user_id as string | null) ?? null;
  const [others, owners] = await Promise.all([
    authUserId
      ? admin.from("users").select("id", { count: "exact", head: true }).eq("auth_user_id", authUserId).eq("status", "active").neq("organization_id", organizationId)
      : Promise.resolve({ count: 0 }),
    profile === "owner"
      ? admin.from("users").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("profile", "owner").eq("status", "active").neq("id", userId)
      : Promise.resolve({ count: 1 }),
  ]);
  return {
    spaceName: String(org?.name ?? "o espaço"),
    name: String(me?.name ?? "Usuário"),
    email: String(me?.email ?? ""),
    authUserId,
    hasOtherSpaces: (others.count ?? 0) > 0,
    blockedReason:
      profile === "owner" && (owners.count ?? 0) === 0
        ? "Você é o único proprietário. Para remover o seu acesso, passe a propriedade a outra pessoa ou exclua o espaço."
        : undefined,
  };
}

/** O que a tela mostra antes de sair. */
export async function getLeaveSpaceInfoAction(): Promise<LeaveSpaceInfo> {
  return withErrorScope(async () => {
    const ctx = await requireTenant();
    const state = await loadState(createSupabaseAdminClient(), ctx.organizationId, ctx.userId, ctx.profile);
    return { spaceName: state.spaceName, hasOtherSpaces: state.hasOtherSpaces, blockedReason: state.blockedReason };
  });
}

export type LeaveSpaceResult = { ok: true; loginDeleted: boolean } | { ok: false; message: string };

/** Sai do espaco. A sessao deste aparelho acaba; a tela leva para o login. */
export async function leaveSpaceAction(confirmWord: string): Promise<LeaveSpaceResult> {
  return withErrorScope(async () => {
    if (String(confirmWord ?? "").trim().toUpperCase() !== LEAVE_CONFIRM_WORD) {
      return { ok: false, message: `Digite ${LEAVE_CONFIRM_WORD} para confirmar.` };
    }
    const ctx = await requireTenant();
    const admin = createSupabaseAdminClient();
    try {
      const state = await loadState(admin, ctx.organizationId, ctx.userId, ctx.profile);
      if (state.blockedReason) return { ok: false, message: state.blockedReason };

      await admin
        .from("organization_invitations")
        .update({ status: "revoked" })
        .eq("organization_id", ctx.organizationId)
        .eq("user_id", ctx.userId)
        .eq("status", "pending");
      const { error } = await admin.from("users").update({ status: "inactive" }).eq("id", ctx.userId).eq("organization_id", ctx.organizationId);
      if (error) {
        logError("[leaveSpace] Acesso não inativado:", error);
        return { ok: false, message: "Não foi possível remover o acesso agora. Tente de novo." };
      }

      // Sem outro espaco, o login e excluido (a equipe do GestaraHub nem entra
      // num espaco: requireTenant recusa quem e do painel).
      let loginDeleted = false;
      if (state.authUserId && !state.hasOtherSpaces) {
        const { error: deleteError } = await admin.auth.admin.deleteUser(state.authUserId);
        if (deleteError) logError("[leaveSpace] Login não excluído:", deleteError);
        else loginDeleted = true;
      }

      await recordServerAudit(admin, {
        organizationId: ctx.organizationId,
        actor: { userId: ctx.userId, name: state.name, profile: ctx.profile },
        action: "inactivated",
        target: { type: "user", id: ctx.userId, label: state.name, profile: ctx.profile },
        predicate: `saiu do espaço${loginDeleted ? " e excluiu o login" : ""}`,
        security: true,
      });
      await notifyOwners(admin, ctx.organizationId, ctx.userId, state.name);

      // Encerra a sessao deste aparelho (o login excluido ja derrubou as outras).
      try {
        const supabase = await createSupabaseServerClient();
        await forgetCurrentSessionVerification(supabase);
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Segue limpando os cookies
      }
      const cookieStore = await cookies();
      cookieStore.delete(SESSION_COOKIE);
      cookieStore.delete(SUBSCRIPTION_COOKIE);
      return { ok: true, loginDeleted };
    } catch (err) {
      logError("[leaveSpace] Erro ao sair do espaço:", err);
      return { ok: false, message: "Não foi possível remover o acesso agora. Tente de novo." };
    }
  });
}

/** Avisa os donos ativos por e-mail. Falha no envio nao desfaz a saida. */
async function notifyOwners(admin: Admin, organizationId: string, leaverId: string, leaverName: string): Promise<void> {
  try {
    const { data: owners } = await admin
      .from("users")
      .select("name, email")
      .eq("organization_id", organizationId)
      .eq("profile", "owner")
      .eq("status", "active")
      .neq("id", leaverId);
    const baseUrl = await resolveAppBaseUrl();
    for (const owner of owners ?? []) {
      if (!owner.email) continue;
      const sent = await sendSpaceNoticeEmail({
        organizationId,
        toEmail: String(owner.email),
        toName: String(owner.name ?? ""),
        title: `${leaverName} saiu do espaço`,
        text: `${leaverName} tirou o próprio acesso ao espaço. O histórico continua no sistema.`,
        actionLabel: "Ver usuários",
        actionUrl: `${baseUrl}/users`,
      });
      if (!sent.ok) logWarn("[leaveSpace] Aviso ao dono não enviado:", sent.error);
    }
  } catch (err) {
    logError("[leaveSpace] Aviso aos donos falhou:", err);
  }
}
