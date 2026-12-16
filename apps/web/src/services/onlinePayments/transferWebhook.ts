import type { SupabaseClient } from "@supabase/supabase-js";
import { formatCents } from "@gestarahub/core/format";
import { recordSystemAudit } from "../server/systemAudit";
import { addMoneyOutFailure, clearWithdrawalFailures } from "./moneyOutFailures";
import { forgetTransferMovements } from "./transferHistory";

/** Parte do aviso `TRANSFER_*` do Asaas que usamos. */
export interface AsaasTransferWebhook {
  id?: string;
  status?: string;
  value?: number;
  failReason?: string | null;
}

const OUTCOME: Record<string, { predicate: string; failed: boolean }> = {
  TRANSFER_DONE: { predicate: "concluído: o dinheiro saiu da conta de recebimento", failed: false },
  TRANSFER_FAILED: { predicate: "falhou no banco: o valor volta para o saldo", failed: true },
  TRANSFER_CANCELLED: { predicate: "cancelado: o valor volta para o saldo", failed: true },
  TRANSFER_BLOCKED: { predicate: "bloqueado pelo parceiro de pagamentos", failed: true },
};

/**
 * Resultado do saque (07/12/2026): o pedido ja fica na Auditoria; aqui entra o
 * desfecho que o Asaas avisa depois. So saques pedidos pelo app (achados em
 * `gateway_outflows`); o resto e ignorado. Devolve o espaco, ou null.
 */
export async function recordTransferOutcome(
  admin: SupabaseClient,
  event: string,
  transfer: AsaasTransferWebhook,
): Promise<string | null> {
  const outcome = OUTCOME[event];
  if (!outcome || !transfer.id) return null;
  const { data: outflow } = await admin
    .from("gateway_outflows")
    .select("organization_id, amount_cents")
    .eq("kind", "transfer")
    .eq("gateway_operation_id", transfer.id)
    .maybeSingle();
  if (!outflow?.organization_id) return null;
  const organizationId = String(outflow.organization_id);
  const amountCents = Number(outflow.amount_cents) || Math.round((Number(transfer.value) || 0) * 100);
  const label = `Saque de ${formatCents(amountCents)}`;
  await recordSystemAudit(admin, "webhook.asaas", {
    organizationId,
    action: "status_changed",
    target: { type: "withdrawal", id: transfer.id, label },
    predicate: `informou que o saque de ${formatCents(amountCents)} foi ${outcome.predicate}${transfer.failReason ? ` (${transfer.failReason})` : ""}`,
    security: true,
    failed: outcome.failed,
  });
  // O dono sabe na hora pelo sino e por e-mail (16/12/2026); um saque que saiu limpa o aviso.
  if (outcome.failed) {
    await addMoneyOutFailure(admin, organizationId, {
      id: transfer.id,
      kind: "withdrawal",
      amountCents,
      at: new Date().toISOString(),
      ...(event === "TRANSFER_BLOCKED" ? { blocked: true } : {}),
    });
  } else {
    await clearWithdrawalFailures(admin, organizationId);
  }
  forgetTransferMovements(organizationId);
  return organizationId;
}
