import type { SupabaseClient } from "@supabase/supabase-js";
import { logError, logWarn, reportError } from "@/lib/log";
import { formatCents } from "@gestarahub/core/format";
import { recordSystemAudit } from "../server/systemAudit";
import { AsaasApiError, getTransfer } from "@/lib/asaas";
import { subaccountKeyOf } from "./gatewayCleanup";
import {
  PENDING_MATCH_WINDOW_MS,
  decideOutflow,
  pickPendingOutflow,
  type OutflowKind,
  type OutflowRow,
  type ValidationDecision,
  type ValidationRequest,
} from "./withdrawalValidationRules";

/**
 * Saidas de dinheiro pedidas pelo app (saque e estorno), gravadas antes de
 * chamar o Asaas para o webhook de validacao de saque aprovar so o que pedimos
 * (07/12/2026, doc technical/25 §9). Tabela `gateway_outflows`, so servidor.
 */

/** Webhook de validacao ligado neste ambiente: o saque nao espera o codigo do Asaas. */
export function withdrawalValidationConfigured(): boolean {
  return Boolean(process.env.ASAAS_WITHDRAWAL_VALIDATION_TOKEN?.trim());
}

/** Grava o pedido. `null`: nao gravou, e sem o registro a validacao recusaria. */
export async function recordOutflowRequest(
  admin: SupabaseClient,
  input: {
    organizationId: string;
    kind: OutflowKind;
    amountCents: number;
    pixKey?: string;
    gatewayPaymentId?: string;
    requestedBy?: string;
  },
): Promise<string | null> {
  const { data, error } = await admin
    .from("gateway_outflows")
    .insert({
      organization_id: input.organizationId,
      kind: input.kind,
      amount_cents: input.amountCents,
      pix_key: input.pixKey?.trim() ?? null,
      gateway_payment_id: input.gatewayPaymentId ?? null,
      requested_by: input.requestedBy ?? null,
    })
    .select("id")
    .single();
  if (error || !data) {
    logError("[gatewayOutflows] Pedido de saída não gravado:", error);
    return null;
  }
  return String(data.id);
}

/** Id da operacao no Asaas, vindo da resposta do pedido. */
export async function attachOutflowOperation(admin: SupabaseClient, outflowId: string, operationId: string | undefined): Promise<void> {
  if (!operationId) return;
  const { error } = await admin
    .from("gateway_outflows")
    .update({ gateway_operation_id: operationId })
    .eq("id", outflowId)
    .is("gateway_operation_id", null);
  if (error) logWarn("[gatewayOutflows] Id do Asaas não gravado (a validação casa pelo valor):", error);
}

/** O Asaas recusou o pedido: nenhuma validacao deve aprovar este registro. */
export async function markOutflowFailed(admin: SupabaseClient, outflowId: string): Promise<void> {
  const { error } = await admin
    .from("gateway_outflows")
    .update({ status: "failed", decided_at: new Date().toISOString() })
    .eq("id", outflowId)
    .eq("status", "requested");
  if (error) logWarn("[gatewayOutflows] Pedido recusado não marcado:", error);
}

const COLUMNS = "id, organization_id, kind, amount_cents, pix_key, gateway_payment_id, gateway_operation_id, status, created_at";

async function findOutflow(admin: SupabaseClient, request: ValidationRequest, now: Date): Promise<OutflowRow | null> {
  if (request.type !== "TRANSFER" && request.type !== "PIX_REFUND") return null;
  if (request.operationId) {
    const { data } = await admin.from("gateway_outflows").select(COLUMNS).eq("gateway_operation_id", request.operationId).maybeSingle();
    if (data) return data as OutflowRow;
  }
  // Resposta do pedido ainda nao gravada: casa pelo tipo, valor e destino.
  const { data: candidates } = await admin
    .from("gateway_outflows")
    .select(COLUMNS)
    .eq("kind", request.type === "TRANSFER" ? "transfer" : "refund")
    .eq("amount_cents", request.amountCents)
    .eq("status", "requested")
    .is("gateway_operation_id", null)
    .gte("created_at", new Date(now.getTime() - PENDING_MATCH_WINDOW_MS).toISOString());
  const row = pickPendingOutflow(request, (candidates ?? []) as OutflowRow[], now);
  // Saque casado so pelo valor e destino (revisao de seguranca de 21/12/2026):
  // o aviso nao diz de qual subconta veio, e um pedido igual feito com a chave
  // de outra subconta casaria com o deste espaco. Confere no Asaas que a
  // transferencia existe na subconta do espaco casado.
  if (row && request.type === "TRANSFER" && !(await transferBelongsTo(String(row.organization_id), request.operationId))) {
    return null;
  }
  if (row && request.operationId) {
    const { error } = await admin
      .from("gateway_outflows")
      .update({ gateway_operation_id: request.operationId })
      .eq("id", row.id)
      .is("gateway_operation_id", null);
    if (error) logWarn("[gatewayOutflows] Id do Asaas não gravado na validação:", error);
  }
  return row;
}

async function transferBelongsTo(organizationId: string, transferId: string | null): Promise<boolean> {
  if (!transferId) return false;
  const apiKey = await subaccountKeyOf(organizationId);
  if (!apiKey) return false;
  try {
    await getTransfer(transferId, apiKey);
    return true;
  } catch (err) {
    if (err instanceof AsaasApiError && (err.status === 404 || err.status === 400 || err.status === 403)) return false;
    throw err;
  }
}

/** Decide e grava a decisao. Toda recusa vira erro para a plataforma: pode ser chave usada fora do app. */
export async function validateOutflow(admin: SupabaseClient, request: ValidationRequest, now = new Date()): Promise<ValidationDecision> {
  const row = await findOutflow(admin, request, now);
  const decision = decideOutflow(request, row, process.env.ASAAS_MASTER_WALLET_ID?.trim() || null);

  if (row && row.status === "requested") {
    const { error } = await admin
      .from("gateway_outflows")
      .update({
        status: decision.status === "APPROVED" ? "approved" : "refused",
        refuse_reason: decision.status === "REFUSED" ? decision.refuseReason : null,
        decided_at: now.toISOString(),
      })
      .eq("id", row.id)
      .eq("status", "requested");
    if (error) logWarn("[gatewayOutflows] Decisão não gravada:", error);
  }

  // Saida bloqueada de um espaco conhecido: fica na Auditoria dele (07/12/2026).
  if (decision.status === "REFUSED" && row?.organization_id) {
    const what = row.kind === "transfer" ? "saque" : "estorno";
    await recordSystemAudit(admin, "webhook.asaas", {
      organizationId: String(row.organization_id),
      action: "updated",
      target: { type: "withdrawal", id: request.operationId ?? undefined, label: `${what === "saque" ? "Saque" : "Estorno"} de ${formatCents(Number(row.amount_cents) || 0)}` },
      predicate: `bloqueou o ${what} de ${formatCents(Number(row.amount_cents) || 0)}: ${decision.refuseReason}`,
      security: true,
      failed: true,
    });
  }

  if (decision.status === "REFUSED") {
    await reportError("asaas.saida-recusada", new Error(decision.refuseReason), {
      source: "webhook",
      organizationId: row?.organization_id ?? undefined,
      context: {
        type: request.type === "OTHER" ? request.rawType : request.type,
        operationId: request.operationId,
        matched: Boolean(row),
      },
    });
  }
  return decision;
}
