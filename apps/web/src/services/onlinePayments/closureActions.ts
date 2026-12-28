"use server";

import type { GatewayClosure } from "@gestarahub/contracts";
import { getSubaccountBalance } from "@/lib/asaas";
import { logError, withErrorScope } from "@/lib/log";
import { selectAllRows } from "@/lib/supabase/select-all";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { readSubaccountKey } from "./subaccountKeyStore";
import { recordServerAudit, userActor } from "../server/systemAudit";
import { requireSameOrganization } from "../server/tenant";
import { cancelGatewayPayment } from "./gatewayCleanup";
import { realSubaccountKey } from "./gatewaySetup";
import { type MoneyOutConfirmation, checkMoneyOutCode } from "./moneyOutCode";

/**
 * Encerrar a conta de recebimento (Zona de perigo, 14/12/2026, doc product/24
 * §8.1). Assistido: o app confere o saldo, cancela as cobrancas online em
 * aberto, desliga a cobranca online e grava o pedido; a equipe do GestaraHub
 * encerra a subconta no painel do Asaas e marca "Encerrada" no painel admin
 * (platform.set_gateway_closure). So o dono, com o codigo do saque.
 */

/** Contestacao ainda aberta: o dinheiro pode voltar ao aluno, nao encerra. */
const OPEN_DISPUTES = ["chargeback_requested", "chargeback_dispute", "chargeback_reversal_pending", "refund_in_progress"];

export interface GatewayClosureCheck {
  /** O espaco tem conta de recebimento de verdade no parceiro. */
  hasAccount: boolean;
  closure?: GatewayClosure;
  /** Saldo disponivel no Asaas; `null` quando nao deu para consultar. */
  balanceCents: number | null;
  /** Pago e ainda nao liberado (cartao). */
  awaitingReleaseCents: number;
  /** Cobrancas online em aberto que serao canceladas. */
  openOnlineCount: number;
  openDisputes: number;
  /** Motivo que trava o pedido, para a tela. Sem motivo: pode pedir. */
  blockedReason?: string;
}

type Admin = ReturnType<typeof createSupabaseAdminClient>;

async function readState(admin: Admin, organizationId: string) {
  const [{ data }, key] = await Promise.all([
    admin.from("organizations").select("settings").eq("id", organizationId).maybeSingle(),
    readSubaccountKey(admin, organizationId),
  ]);
  const online = ((data?.settings as Record<string, unknown> | null)?.onlinePayments ?? {}) as Record<string, unknown>;
  return {
    settings: (data?.settings as Record<string, unknown> | null) ?? {},
    online,
    closure: online.closure as GatewayClosure | undefined,
    key: realSubaccountKey(key),
  };
}

async function check(admin: Admin, organizationId: string): Promise<GatewayClosureCheck> {
  const state = await readState(admin, organizationId);
  const [releaseRows, openRows, disputeRows] = await Promise.all([
    selectAllRows(() =>
      admin
        .from("online_payments")
        .select("net_amount_cents")
        .eq("organization_id", organizationId)
        .eq("status", "paid")
        .eq("funds_released", false)
        .or("dispute_status.is.null,dispute_status.not.in.(refunded,refund_in_progress)"),
    ),
    admin.from("online_payments").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "awaiting"),
    admin.from("online_payments").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).in("dispute_status", OPEN_DISPUTES),
  ]);
  const awaitingReleaseCents = (releaseRows.data ?? []).reduce((t, r) => t + (Number(r.net_amount_cents) || 0), 0);
  const openDisputes = disputeRows.count ?? 0;

  let balanceCents: number | null = null;
  if (state.key && process.env.ASAAS_API_KEY) {
    try {
      const res = await getSubaccountBalance(state.key);
      balanceCents = Math.round((res.balance || 0) * 100);
    } catch (err) {
      logError("[gatewayClosure] Saldo do Asaas não consultado:", err);
    }
  } else {
    balanceCents = 0;
  }

  const result: GatewayClosureCheck = {
    hasAccount: Boolean(state.key),
    closure: state.closure,
    balanceCents,
    awaitingReleaseCents,
    openOnlineCount: openRows.count ?? 0,
    openDisputes,
  };
  if (!state.key) result.blockedReason = "Este espaço não tem conta de recebimento aberta.";
  else if (state.closure) result.blockedReason = "O encerramento já foi pedido.";
  else if (balanceCents === null) result.blockedReason = "Não foi possível conferir o saldo agora. Tente de novo em alguns minutos.";
  else if (balanceCents > 0) result.blockedReason = "Saque o saldo antes de encerrar.";
  else if (awaitingReleaseCents > 0) result.blockedReason = "Há pagamentos ainda não liberados. Espere a liberação e saque.";
  else if (openDisputes > 0) result.blockedReason = "Há contestação ou estorno em andamento. Espere terminar.";
  return result;
}

/** O que a tela mostra antes do pedido: saldo, a liberar, cobrancas abertas e o que trava. */
export async function getGatewayClosureCheckAction(organizationId: string): Promise<GatewayClosureCheck> {
  return withErrorScope(async () => {
    await requireSameOrganization(organizationId, { profiles: ["owner"] });
    return check(createSupabaseAdminClient(), organizationId);
  });
}

export interface GatewayClosureResult {
  success: boolean;
  error?: string;
  /** Codigo errado: nada foi feito, a tela fica no passo do codigo. */
  codeError?: boolean;
  closure?: GatewayClosure;
  canceledCount?: number;
}

/** Pede o encerramento: confere de novo, cancela o que esta aberto e desliga a cobranca online. */
export async function requestGatewayClosureAction(
  organizationId: string,
  confirmation?: MoneyOutConfirmation,
): Promise<GatewayClosureResult> {
  return withErrorScope(async () => {
    const ctx = await requireSameOrganization(organizationId, { profiles: ["owner"] });
    const admin = createSupabaseAdminClient();
    try {
      const before = await check(admin, organizationId);
      if (before.blockedReason) return { success: false, error: before.blockedReason };

      // Conta de verdade no parceiro: pede o codigo (app ou e-mail), como o saque.
      if (process.env.ASAAS_API_KEY) {
        const codeError = await checkMoneyOutCode(confirmation);
        if (codeError) return { success: false, error: codeError, codeError: true };
      }

      const state = await readState(admin, organizationId);
      // Cobrancas online em aberto: cancela no Asaas (senao o aluno ainda paga) e aqui.
      const { data: open } = await admin
        .from("online_payments")
        .select("id, gateway_provider, gateway_payment_id")
        .eq("organization_id", organizationId)
        .eq("status", "awaiting");
      const toCancel: string[] = [];
      const pendingAtGateway: string[] = [];
      for (const row of open ?? []) {
        if (row.gateway_provider === "asaas" && row.gateway_payment_id && state.key) {
          const result = await cancelGatewayPayment(String(row.gateway_payment_id), state.key);
          if (result === "paid") continue; // ja paga: o webhook da a baixa
          if (result === "failed") pendingAtGateway.push(String(row.id));
        }
        toCancel.push(String(row.id));
      }
      if (toCancel.length > 0) {
        await admin
          .from("online_payments")
          .update({ status: "canceled", canceled_reason: "Conta de recebimento em encerramento" })
          .eq("organization_id", organizationId)
          .in("id", toCancel);
      }
      if (pendingAtGateway.length > 0) {
        await admin.from("online_payments").update({ gateway_cancel_pending: true }).eq("organization_id", organizationId).in("id", pendingAtGateway);
      }

      const actor = await userActor(admin, ctx);
      const closure: GatewayClosure = { status: "requested", requestedAt: new Date().toISOString(), requestedByName: actor.name };
      const { error } = await admin
        .from("organizations")
        .update({ settings: { ...state.settings, onlinePayments: { ...state.online, enabled: false, closure } } })
        .eq("id", organizationId);
      if (error) {
        logError("[gatewayClosure] Pedido de encerramento não gravado:", error);
        return { success: false, error: "Não foi possível pedir o encerramento. Tente de novo." };
      }

      await recordServerAudit(admin, {
        organizationId,
        actor,
        action: "updated",
        target: { type: "settings", label: "Conta de recebimento" },
        predicate: `pediu o encerramento da conta de recebimento${toCancel.length > 0 ? ` (${toCancel.length} cobrança${toCancel.length === 1 ? "" : "s"} online cancelada${toCancel.length === 1 ? "" : "s"})` : ""}`,
        changes: [{ field: "enabled", label: "Cobrança online", before: state.online.enabled ? "Ligada" : "Desligada", after: "Desligada" }],
        security: true,
      });
      return { success: true, closure, canceledCount: toCancel.length };
    } catch (err) {
      logError("[gatewayClosure] Erro ao pedir o encerramento:", err);
      return { success: false, error: "Não foi possível pedir o encerramento. Tente de novo." };
    }
  });
}

/** Desistir enquanto a equipe nao encerrou. A cobranca online fica desligada; o dono liga de novo se quiser. */
export async function cancelGatewayClosureAction(organizationId: string): Promise<GatewayClosureResult> {
  return withErrorScope(async () => {
    const ctx = await requireSameOrganization(organizationId, { profiles: ["owner"] });
    const admin = createSupabaseAdminClient();
    try {
      const state = await readState(admin, organizationId);
      if (state.closure?.status !== "requested") {
        return { success: false, error: state.closure ? "A conta já foi encerrada no parceiro." : "Não há pedido de encerramento." };
      }
      const online = { ...state.online };
      delete online.closure;
      const { error } = await admin.from("organizations").update({ settings: { ...state.settings, onlinePayments: online } }).eq("id", organizationId);
      if (error) {
        logError("[gatewayClosure] Desistência não gravada:", error);
        return { success: false, error: "Não foi possível desistir agora. Tente de novo." };
      }
      await recordServerAudit(admin, {
        organizationId,
        actor: await userActor(admin, ctx),
        action: "updated",
        target: { type: "settings", label: "Conta de recebimento" },
        predicate: "desistiu do encerramento da conta de recebimento",
        security: true,
      });
      return { success: true };
    } catch (err) {
      logError("[gatewayClosure] Erro ao desistir do encerramento:", err);
      return { success: false, error: "Não foi possível desistir agora. Tente de novo." };
    }
  });
}
