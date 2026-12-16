import type { SupabaseClient } from "@supabase/supabase-js";
import type { MoneyOutFailure } from "@gestarahub/contracts";
import { formatCents } from "@gestarahub/core/format";
import { moneyOutFailureCopy } from "@/lib/money-out-failure-copy";
import { logWarn } from "@/lib/log";
import { notifyPlanManagers, planEmailAppUrl } from "../server/planEmails";
import { recordSystemAudit } from "../server/systemAudit";

/**
 * Dinheiro que o parceiro nao deixou sair (16/12/2026): saque que falhou e
 * estorno negado. Antes o saque so ia para a Auditoria e o estorno negado ficava
 * "em andamento" para sempre. Fica em `settings.onlinePayments.moneyOutFailures`
 * (so o servidor grava), aparece no sino por 7 dias e vai por e-mail ao dono e
 * ao gerente. Modulo so do servidor, sem "use server".
 */

/** O bastante para o sino; os antigos seguem na Auditoria. */
const MAX_FAILURES = 5;

async function updateFailures(
  admin: SupabaseClient,
  organizationId: string,
  change: (current: MoneyOutFailure[]) => MoneyOutFailure[],
): Promise<boolean> {
  const { data: org } = await admin.from("organizations").select("settings").eq("id", organizationId).throwOnError().maybeSingle();
  if (!org) return false;
  const settings = (org.settings as Record<string, unknown> | null) ?? {};
  const online = (settings.onlinePayments as { moneyOutFailures?: MoneyOutFailure[] } | undefined) ?? {};
  const current = online.moneyOutFailures ?? [];
  const next = change(current);
  if (next === current) return false;
  await admin
    .from("organizations")
    .update({ settings: { ...settings, onlinePayments: { ...online, moneyOutFailures: next } } })
    .eq("id", organizationId)
    .throwOnError();
  return true;
}

/** Guarda o aviso e manda o e-mail. O mesmo saque ou estorno avisa uma vez so. */
export async function addMoneyOutFailure(admin: SupabaseClient, organizationId: string, failure: MoneyOutFailure): Promise<void> {
  const added = await updateFailures(admin, organizationId, (current) =>
    current.some((f) => f.id === failure.id) ? current : [failure, ...current].slice(0, MAX_FAILURES),
  );
  if (!added) return;
  const copy = moneyOutFailureCopy(failure);
  try {
    await notifyPlanManagers(admin, organizationId, {
      title: copy.title,
      text: copy.text,
      action: copy.action,
      actionUrl: `${planEmailAppUrl()}${copy.href}`,
    });
  } catch (error) {
    logWarn("[moneyOutFailures] E-mail do saque ou estorno que não saiu não enviado:", error);
  }
}

/** Um saque saiu: os avisos de saque que falhou deixam de valer. */
export async function clearWithdrawalFailures(admin: SupabaseClient, organizationId: string): Promise<void> {
  await updateFailures(admin, organizationId, (current) =>
    current.some((f) => f.kind === "withdrawal") ? current.filter((f) => f.kind !== "withdrawal") : current,
  );
}

/** Estorno pedido de novo e aceito: o aviso de negado deixa de valer. */
export async function clearRefundFailure(admin: SupabaseClient, organizationId: string, gatewayPaymentId: string): Promise<void> {
  await updateFailures(admin, organizationId, (current) =>
    current.some((f) => f.id === gatewayPaymentId) ? current.filter((f) => f.id !== gatewayPaymentId) : current,
  );
}

/**
 * Estorno negado pelo parceiro (`PAYMENT_REFUND_DENIED`): o pagamento volta a
 * valer (sai de "estorno em andamento") e o dono pode pedir de novo. Se a
 * cobranca ja tinha sido reaberta ou encerrada contando com a devolucao, nada
 * muda nela: quem decide e o dono. Quem chama confere antes, na API do Asaas,
 * que o pagamento segue pago. Devolve o espaco, ou `null` sem estorno em andamento.
 */
export async function recordRefundDenied(admin: SupabaseClient, gatewayPaymentId: string): Promise<string | null> {
  const { data: payment } = await admin
    .from("online_payments")
    .update({ dispute_status: null, disputed_at: null })
    .eq("gateway_payment_id", gatewayPaymentId)
    .eq("gateway_provider", "asaas")
    .eq("status", "paid")
    .eq("dispute_status", "refund_in_progress")
    .select("organization_id, charge_id, amount_cents, refund_handled_at")
    .throwOnError()
    .maybeSingle();
  if (!payment?.organization_id) return null;
  const organizationId = String(payment.organization_id);
  const amountCents = Number(payment.amount_cents) || 0;
  await recordSystemAudit(admin, "webhook.asaas", {
    organizationId,
    action: "updated",
    target: { type: "charge", id: String(payment.charge_id), label: `Estorno de ${formatCents(amountCents)}` },
    predicate: `negou o estorno de ${formatCents(amountCents)}: o dinheiro continua na conta de recebimento`,
    security: true,
    failed: true,
  });
  await addMoneyOutFailure(admin, organizationId, {
    id: gatewayPaymentId,
    kind: "refund",
    amountCents,
    at: new Date().toISOString(),
    chargeId: String(payment.charge_id),
    ...(payment.refund_handled_at ? { chargeHandled: true } : {}),
  });
  return organizationId;
}
