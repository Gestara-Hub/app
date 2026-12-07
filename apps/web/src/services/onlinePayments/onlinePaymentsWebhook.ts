import type { OnlinePayment, OnlinePaymentDisputeStatus } from "@gestarahub/contracts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cancelGatewayPayment, subaccountKeyOf } from "./gateway";
import { chargeMethodOf, mapRowToOnlinePayment } from "./onlinePaymentsRows";
import { logError } from "@/lib/log";
import type { SupabaseClient } from "@supabase/supabase-js";
import { newTicketCode } from "../events/eventShared";

/**
 * Baixa, expiracao e cancelamento vindos do webhook do Asaas (app/api/webhooks).
 * Modulo so do servidor, sem "use server" de proposito (doc 15, fatia 3): como
 * action, qualquer um marcaria um pagamento como pago pelo navegador.
 */

export async function markOnlinePaymentPaidInDb(
  gatewayPaymentId: string,
  paidAtISO: string,
  provider?: string,
  /** Do webhook: valor liquido do Asaas (centavos) e o meio usado. Troca a tarifa estimada pela real. */
  settlement?: {
    netValueCents?: number;
    paidMethod?: OnlinePayment["paidMethod"];
    /** Pago x disponivel: CONFIRMED (released false) e RECEIVED (released true). */
    release?: { released: boolean; creditDate?: string };
    /** Comprovante do parceiro (pagina publica /p/<codigo>). */
    receiptUrl?: string;
  },
): Promise<{
  payment: OnlinePayment;
  chargeId: string;
  newlyPaid: boolean;
  /**
   * Pago, mas a cobranca nao estava mais em aberto: "already_paid" (paga por
   * outro meio ou outro codigo) ou "closed" (cancelada ou isenta). A cobranca
   * fica como estava; o valor recebido vira aviso para o dono.
   */
  conflict?: "already_paid" | "closed";
} | null> {
  const adminClient = createSupabaseAdminClient();

  // Ja estava pago? (cartao: CONFIRMED e depois RECEIVED; aviso repetido)
  let before = adminClient.from("online_payments").select("status").eq("gateway_payment_id", gatewayPaymentId);
  if (provider) before = before.eq("gateway_provider", provider);
  const { data: previous } = await before.maybeSingle();

  const real: Record<string, unknown> = {};
  if (settlement?.paidMethod) real.paid_method = settlement.paidMethod;
  if (settlement?.receiptUrl) real.receipt_url = settlement.receiptUrl;
  if (typeof settlement?.netValueCents === "number") {
    let lookup = adminClient
      .from("online_payments")
      .select("amount_cents, split_amount_cents")
      .eq("gateway_payment_id", gatewayPaymentId);
    if (provider) lookup = lookup.eq("gateway_provider", provider);
    const { data: current } = await lookup.maybeSingle();
    if (current) {
      const amount = Number(current.amount_cents) || 0;
      const split = Number(current.split_amount_cents) || 0;
      // netValue do Asaas ja desconta a tarifa dele; o split sai depois, na liquidacao.
      real.gateway_fee_cents = Math.max(0, amount - settlement.netValueCents);
      real.net_amount_cents = Math.max(0, settlement.netValueCents - split);
    }
  }

  if (settlement?.release) {
    const { released, creditDate } = settlement.release;
    if (released) {
      real.funds_released = true;
      if (creditDate) real.credit_date = creditDate;
    } else {
      // CONFIRMED atrasado (depois do RECEIVED) nao volta o valor para "a liberar".
      let lookup = adminClient
        .from("online_payments")
        .select("funds_released")
        .eq("gateway_payment_id", gatewayPaymentId);
      if (provider) lookup = lookup.eq("gateway_provider", provider);
      const { data: current } = await lookup.maybeSingle();
      if (!current?.funds_released) {
        real.funds_released = false;
        if (creditDate) real.credit_date = creditDate;
      }
    }
  }

  // 1. Atualiza online_payments
  let query = adminClient
    .from("online_payments")
    .update({
      status: "paid",
      paid_at: paidAtISO,
      ...real,
    })
    .eq("gateway_payment_id", gatewayPaymentId);

  if (provider) {
    query = query.eq("gateway_provider", provider);
  }

  const { data: updatedPayment, error: paymentError } = await query
    .select()
    .maybeSingle();

  if (paymentError || !updatedPayment) {
    logError(
      "[onlinePaymentsBackend] Erro ao marcar online_payment como pago:",
      paymentError,
    );
    return null;
  }

  const payment = mapRowToOnlinePayment(updatedPayment);

  const newlyPaid = previous?.status !== "paid";
  if (!newlyPaid) return { payment, chargeId: payment.chargeId, newlyPaid };

  // 2. Baixa na cobranca, so se ela ainda esta em aberto (gravacao condicional,
  // sem corrida). Cancelada (troca de plano, inativacao, saida da aula) nao volta
  // a valer ao lado da substituta, e a paga em dinheiro nao vira Pix.
  const { data: settled, error: chargeError } = await adminClient
    .from("charges")
    .update({
      status: "paid",
      // Meio real do webhook; sem ele, pela forma gerada (link e cartao, Pix e Pix, o resto outro).
      method: chargeMethodOf(payment),
      paid_via: "online",
      paid_at: paidAtISO,
    })
    .eq("id", payment.chargeId)
    .in("status", ["pending", "overdue"])
    .select("id");

  if (chargeError) {
    logError(
      "[onlinePaymentsBackend] Erro ao atualizar charge após pagamento online:",
      chargeError,
    );
    return { payment, chargeId: payment.chargeId, newlyPaid };
  }
  if (!settled || settled.length === 0) {
    const { data: current } = await adminClient.from("charges").select("status").eq("id", payment.chargeId).maybeSingle();
    return { payment, chargeId: payment.chargeId, newlyPaid, conflict: current?.status === "paid" ? "already_paid" : "closed" };
  }

  await confirmPaidEventReservationInDb(adminClient, payment.chargeId);
  return { payment, chargeId: payment.chargeId, newlyPaid };
}


export async function expireOnlinePaymentInDb(
  gatewayPaymentId: string,
  provider?: string,
): Promise<boolean> {
  const adminClient = createSupabaseAdminClient();
  let lookup = adminClient
    .from("online_payments")
    .select("id, organization_id, gateway_provider")
    .eq("gateway_payment_id", gatewayPaymentId)
    .eq("status", "awaiting");
  if (provider) lookup = lookup.eq("gateway_provider", provider);
  const { data: row } = await lookup.maybeSingle();
  if (!row) return true;

  // Venceu no Asaas, mas la ainda e pagavel: exclui, para "Expirado" valer nos dois lados.
  let pending = false;
  if (row.gateway_provider === "asaas") {
    const key = await subaccountKeyOf(String(row.organization_id));
    if (key) {
      const result = await cancelGatewayPayment(gatewayPaymentId, key);
      if (result === "paid") return true; // o webhook de pagamento da a baixa
      pending = result === "failed";
    }
  }
  const { error } = await adminClient
    .from("online_payments")
    .update({ status: "expired", ...(pending ? { gateway_cancel_pending: true } : {}) })
    .eq("id", row.id)
    .eq("status", "awaiting");
  return !error;
}


/**
 * Estorno ou contestacao avisados pelo parceiro (doc product/25, urgencia): grava
 * o ultimo aviso no pagamento pago. A cobranca continua paga; o dono ve no sino,
 * no topo e numa modal e decide. Devolve o pagamento para a auditoria.
 */
export async function markOnlinePaymentDisputeInDb(
  gatewayPaymentId: string,
  provider: string | undefined,
  status: OnlinePaymentDisputeStatus,
): Promise<OnlinePayment | null> {
  const adminClient = createSupabaseAdminClient();
  let query = adminClient
    .from("online_payments")
    .update({ dispute_status: status, disputed_at: new Date().toISOString() })
    .eq("gateway_payment_id", gatewayPaymentId)
    .eq("status", "paid");
  if (provider) query = query.eq("gateway_provider", provider);
  const { data, error } = await query.select("*").maybeSingle();
  if (error) {
    logError("[onlinePayments] Erro ao registrar o estorno ou a contestação:", error);
    return null;
  }
  return data ? mapRowToOnlinePayment(data) : null;
}

export async function cancelOnlinePaymentByGatewayIdInDb(
  gatewayPaymentId: string,
  provider?: string,
  reason: string = "Cancelado no gateway",
): Promise<boolean> {
  const adminClient = createSupabaseAdminClient();
  let query = adminClient
    .from("online_payments")
    .update({ status: "canceled", canceled_reason: reason })
    .eq("gateway_payment_id", gatewayPaymentId)
    .eq("status", "awaiting");

  if (provider) {
    query = query.eq("gateway_provider", provider);
  }

  const { data: canceled, error } = await query.select("id, organization_id, amount_cents, method");
  // Auditoria (07/12/2026): codigo apagado fora do app (no painel do parceiro).
  for (const row of canceled ?? []) {
    const { recordSystemAudit } = await import("../server/systemAudit");
    const { formatCents } = await import("@gestarahub/core/format");
    await recordSystemAudit(adminClient, "webhook.asaas", {
      organizationId: String(row.organization_id),
      action: "cancelled",
      target: { type: "online_payment", id: String(row.id), label: `Código de ${formatCents(Number(row.amount_cents) || 0)}` },
      predicate: `informou que um código de pagamento de ${formatCents(Number(row.amount_cents) || 0)} foi apagado no parceiro (${reason})`,
    });
  }
  return !error;
}



/**
 * Evento "vaga so com o pagamento" (doc product/29 P5): o Pix ou cartao caiu,
 * a reserva vira inscricao confirmada com o ingresso. So reserva ainda valendo
 * a confirmacao (gravacao condicional: a reserva que caiu nao volta).
 */
async function confirmPaidEventReservationInDb(adminClient: SupabaseClient, chargeId: string): Promise<void> {
  try {
    const { data: charge } = await adminClient.from("charges").select("event_registration_id").eq("id", chargeId).maybeSingle();
    const registrationId = charge?.event_registration_id as string | null | undefined;
    if (!registrationId) return;
    // A reserva ja tem o codigo desde a inscricao (o endereco da pagina): mantem.
    const { data: registration } = await adminClient
      .from("event_registrations")
      .select("ticket_code")
      .eq("id", registrationId)
      .maybeSingle();
    const { error } = await adminClient
      .from("event_registrations")
      .update({ status: "confirmed", hold_until: null, ticket_code: registration?.ticket_code ?? newTicketCode() })
      .eq("id", registrationId)
      .eq("status", "reserved");
    if (error) logError("[onlinePaymentsBackend] Erro ao confirmar a reserva do evento:", error);
  } catch (err) {
    logError("[onlinePaymentsBackend] Erro ao confirmar a reserva do evento:", err);
  }
}
