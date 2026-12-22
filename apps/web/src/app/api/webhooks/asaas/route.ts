import { after, NextResponse } from "next/server";
import { AsaasApiError, getPayment, getSubscription, type AsaasPaymentResponse, type AsaasWebhookPayload } from "@/lib/asaas";
import { decodePlanChangeReference } from "@/lib/subscription";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  recordPlanChangePaymentPaid,
  recordPlanPaymentRefunded,
  recordPlanPixAutomatic,
  recordSubscriptionPaymentOpen,
  recordSubscriptionPaymentPaid,
  recordSubscriptionRemoved,
} from "@/services/server/subscriptionPlan";
import { syncPlanInvoiceFromWebhook } from "@/services/server/subscriptionInvoices";
import { settleAsaasPayment } from "@/services/onlinePayments/asaasSettlement";
import {
  expireOnlinePaymentInDb,
  markOnlinePaymentDisputeInDb,
  cancelOnlinePaymentByGatewayIdInDb,
} from "@/services/onlinePayments/onlinePaymentsWebhook";
import { recheckFeesAfterPayment, verifyGatewayPaymentForWebhook } from "@/services/onlinePayments/gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OnlinePaymentDisputeStatus } from "@gestarahub/contracts";
import { logError, logWarn, reportError } from "@/lib/log";
import { beginWebhookEvent, finishWebhookEvent } from "@/services/server/backgroundRuns";
import {
  auditOnlinePaymentConflict,
  auditOnlinePaymentDispute,
  auditOnlinePaymentPaid,
  auditOnlinePaymentPartialRefund,
} from "@/services/onlinePayments/onlinePaymentAudit";
import { asaasSubaccountWebhookToken, safeEqual } from "@/lib/security/webhook-signature";
import { recordAccountStatusFromWebhook } from "@/services/onlinePayments/accountStatus";
import { recordApiKeyEvent } from "@/services/onlinePayments/apiKeyHealth";
import { recordRefundDenied } from "@/services/onlinePayments/moneyOutFailures";
import { recordBalanceEvent, recordCommercialInfoExpiration } from "@/services/onlinePayments/accountNotices";
import { recordTransferOutcome, type AsaasTransferWebhook } from "@/services/onlinePayments/transferWebhook";

export async function POST(req: Request) {
  // 1. Token do webhook: o Asaas manda em "asaas-access-token" o authToken
  //    cadastrado. Subconta (URL com ?space=, 22/12/2026): o token dela,
  //    derivado do ASAAS_WEBHOOK_SECRET. Conta principal (e subconta ainda nao
  //    recadastrada): o ASAAS_WEBHOOK_SECRET. Sem o cabecalho, recusa.
  const webhookSecret = process.env.ASAAS_WEBHOOK_SECRET?.trim();
  const space = new URL(req.url).searchParams.get("space");
  if (webhookSecret) {
    const headerToken = req.headers.get("asaas-access-token");
    const expected = space ? asaasSubaccountWebhookToken(webhookSecret, space) : webhookSecret;
    if (!safeEqual(headerToken, expected)) {
      logWarn("[Asaas Webhook] Token de autenticação ausente ou inválido.");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    logError("[Asaas Webhook] ASAAS_WEBHOOK_SECRET não configurada; recusando.");
    return NextResponse.json({ error: "Webhook não configurado." }, { status: 503 });
  }

  let payload: (AsaasWebhookPayload & { id?: string }) | null = null;
  try {
    payload = (await req.json()) as AsaasWebhookPayload & { id?: string };
  } catch {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }
  const { event, payment, subscription, authorization, invoice, account, accountStatus, accessToken } = payload ?? {};
  // So o nome do evento e obrigatorio (25/11/2026). Aviso de um tipo que a rota
  // ainda nao trata (saque, chave de API...) e reconhecido e guardado: recusar
  // fazia o Asaas tentar de novo e pausar a fila inteira da subconta, com os
  // avisos de pagamento junto.
  if (!event || typeof event !== "string") {
    return NextResponse.json({ error: "Payload inválido. 'event' é obrigatório." }, { status: 400 });
  }
  // Saque (07/12/2026): o desfecho do saque pedido pelo app vai para a Auditoria.
  const transfer = (payload as { transfer?: AsaasTransferWebhook } | null)?.transfer;
  const known = Boolean(payment?.id || subscription?.id || authorization?.id || invoice?.id || account?.id || transfer?.id);

  // 2. Cada aviso vira uma linha (doc technical/23); o mesmo aviso repetido,
  //    ja tratado, so e reconhecido (o Asaas manda "pelo menos uma vez").
  const admin = createSupabaseAdminClient();
  const record = await beginWebhookEvent(admin, {
    eventId: payload?.id,
    event,
    paymentId: payment?.id ?? invoice?.payment ?? undefined,
    subscriptionId: subscription?.id ?? payment?.subscription ?? authorization?.subscriptionId ?? undefined,
  });
  if (record.duplicate) return NextResponse.json({ success: true, duplicate: true });

  try {
    // Analise da subconta no Asaas (25/11/2026): situacao cadastral nova do espaco.
    const handled: Handled = !known
      ? { status: "ignored", outcome: `${event}: ainda não tratado` }
      : event.startsWith("TRANSFER_") && transfer?.id
        ? await handleTransfer(admin, event, transfer)
      : event.startsWith("BALANCE_VALUE_") && account?.id
        ? await handleBalance(admin, account.id, event, payload?.id, payload?.balanceData)
      : event.startsWith("ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIR") && account?.id
        ? await handleCommercialInfoExpiration(admin, account.id, event, payload?.additionalInfo?.scheduledDate)
      : event.startsWith("ACCOUNT_STATUS_") && account?.id
        ? await handleAccountStatus(admin, account.id, accountStatus ?? {})
        : event.startsWith("ACCESS_TOKEN_") && account?.id
          ? await handleApiKey(admin, account.id, event, accessToken)
          : await handleEvent(admin, event, payment, subscription, authorization, invoice);
    await finishWebhookEvent(admin, record.id, handled);
    // Aviso de outro espaco pela URL de uma subconta: o token dela foi usado
    // fora do lugar. O pagamento ja foi conferido no Asaas; aqui so avisa.
    if (space && handled.organizationId && handled.organizationId !== space) {
      logWarn("[Asaas Webhook] Aviso de outro espaço pela URL de uma subconta.", { event });
    }
    return NextResponse.json({ success: true, processed: handled.status === "processed" });
  } catch (error) {
    const reference = await reportError("webhook.asaas", error, { source: "webhook", context: { event } });
    await finishWebhookEvent(admin, record.id, { status: "failed", errorReference: reference });
    // 500: o Asaas tenta de novo, e a linha do aviso volta a ser tratada.
    return NextResponse.json({ error: "Erro interno ao processar webhook." }, { status: 500 });
  }
}

type Handled = { status: "processed" | "ignored"; organizationId?: string; outcome: string };

async function handleTransfer(admin: SupabaseClient, event: string, transfer: AsaasTransferWebhook): Promise<Handled> {
  const organizationId = await recordTransferOutcome(admin, event, transfer);
  return organizationId
    ? { status: "processed", organizationId, outcome: `saque: ${event}` }
    : { status: "ignored", outcome: `${event}: saque fora do app ou sem desfecho` };
}

async function handleAccountStatus(
  admin: SupabaseClient,
  accountId: string,
  status: NonNullable<AsaasWebhookPayload["accountStatus"]>,
): Promise<Handled> {
  const organizationId = await recordAccountStatusFromWebhook(admin, accountId, status);
  return organizationId
    ? { status: "processed", organizationId, outcome: `conta de recebimento: ${status.general ?? "situação"}` }
    : { status: "ignored", outcome: "conta de recebimento não encontrada" };
}

/** Confirmacao anual dos dados da conta (19/12/2026): vai vencer ou venceu. */
async function handleCommercialInfoExpiration(
  admin: SupabaseClient,
  accountId: string,
  event: string,
  scheduledDate: string | null | undefined,
): Promise<Handled> {
  const organizationId = await recordCommercialInfoExpiration(admin, accountId, event, scheduledDate);
  return organizationId
    ? { status: "processed", organizationId, outcome: `dados da conta: ${event.endsWith("_EXPIRED") ? "venceram" : "vencem em breve"}` }
    : { status: "ignored", outcome: "conta de recebimento não encontrada" };
}

/** Saldo bloqueado ou liberado (19/12/2026). */
async function handleBalance(
  admin: SupabaseClient,
  accountId: string,
  event: string,
  eventId: string | undefined,
  balance: AsaasWebhookPayload["balanceData"],
): Promise<Handled> {
  const blocked = event === "BALANCE_VALUE_BLOCKED";
  if (!blocked && event !== "BALANCE_VALUE_UNBLOCKED") return { status: "ignored", outcome: `${event}: ainda não tratado` };
  const organizationId = await recordBalanceEvent(admin, accountId, {
    eventId: eventId ?? `${event}:${balance?.date ?? ""}:${balance?.value ?? ""}`,
    blocked,
    value: balance?.value,
    type: balance?.type,
    paymentId: balance?.paymentId,
  });
  return organizationId
    ? { status: "processed", organizationId, outcome: blocked ? "saldo bloqueado" : "saldo liberado" }
    : { status: "ignored", outcome: "conta de recebimento não encontrada" };
}

/** Chave de API da subconta (27/11/2026): expirou, desligou, vai expirar. */
async function handleApiKey(
  admin: SupabaseClient,
  accountId: string,
  event: string,
  accessToken: AsaasWebhookPayload["accessToken"],
): Promise<Handled> {
  const result = await recordApiKeyEvent(admin, accountId, event, accessToken);
  return result
    ? { status: "processed", organizationId: result.organizationId, outcome: result.outcome }
    : { status: "ignored", outcome: "chave de API de conta que não é de espaço" };
}

async function handleEvent(
  admin: SupabaseClient,
  event: AsaasWebhookPayload["event"],
  payment: AsaasPaymentResponse | undefined,
  subscription: AsaasWebhookPayload["subscription"],
  authorization?: AsaasWebhookPayload["authorization"],
  invoice?: AsaasWebhookPayload["invoice"],
): Promise<Handled> {
  // Nota fiscal do Plano GestaraHub (conta principal, doc technical/24 §7.1).
  if (event.startsWith("INVOICE_")) {
    if (!invoice?.id) return { status: "ignored", outcome: "nota sem id" };
    const organizationId = await syncPlanInvoiceFromWebhook(admin, invoice);
    return organizationId
      ? { status: "processed", organizationId, outcome: `plano: nota fiscal ${event}` }
      : { status: "ignored", outcome: "nota fora do plano" };
  }
  // Pix Automatico da assinatura do Plano GestaraHub (19/11/2026).
  if (event.startsWith("PIX_AUTOMATIC_RECURRING_AUTHORIZATION_")) {
    const changed = authorization?.id ? await recordPlanPixAutomatic(admin, authorization) : false;
    return changed
      ? { status: "processed", outcome: `plano: Pix Automático ${authorization?.status}` }
      : { status: "ignored", outcome: "Pix Automático" };
  }
  // Assinatura do Plano GestaraHub encerrada direto no Asaas (doc product/13 §6).
  if (event.startsWith("SUBSCRIPTION_")) {
    const removed =
      (event === "SUBSCRIPTION_DELETED" || event === "SUBSCRIPTION_INACTIVATED") && subscription?.id
        ? await removedSubscriptionOnAsaas(subscription.id).then((remote) => (remote ? recordSubscriptionRemoved(admin, remote) : false))
        : false;
    return removed ? { status: "processed", outcome: "plano: assinatura removida no parceiro" } : { status: "ignored", outcome: "assinatura" };
  }
  if (!payment) return { status: "ignored", outcome: "sem cobrança" };

  // Cobrancas do Plano GestaraHub: renovacao da assinatura ou diferenca de um upgrade.
  const plan = await handlePlanPayment(event, payment);
  if (plan !== null) return plan ? { status: "processed", outcome: `plano: ${event}` } : { status: "ignored", outcome: `plano: ${event}` };

  // Liquidacao / confirmacao de pagamento de aluno (subconta).
  if (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") {
    const verification = await verifyGatewayPaymentForWebhook(admin, payment);
    if (!verification.ok) {
      logWarn(
        `[Asaas Webhook] Pagamento ${payment.id} não confirmado na consulta ao Asaas (${verification.status}); baixa ignorada.`,
      );
      return { status: "ignored", outcome: `pagamento não confirmado no Asaas (${verification.status})` };
    }
    const verified = verification.payment;
    // CONFIRMED: pago, saldo ainda nao liberado (cartao ~32 dias). RECEIVED: disponivel.
    const released =
      verified.status === "RECEIVED" ||
      verified.status === "RECEIVED_IN_CASH" ||
      (!verified.status && event === "PAYMENT_RECEIVED");
    const result = await settleAsaasPayment(verified, released);
    if (!result) {
      logWarn(`[Asaas Webhook] Pagamento ${payment.id} não encontrado na base local do GestaraHub.`);
      return { status: "ignored", outcome: "pagamento não encontrado" };
    }
    const paid = result.payment;
    if (paid.organizationId) {
      // Tarifa real diferente da tabela gravada: a tarifa da subconta mudou.
      after(() =>
        recheckFeesAfterPayment({
          organizationId: paid.organizationId!,
          paidMethod: paid.paidMethod,
          chargedCents: paid.amountCents,
          realFeeCents: paid.gatewayFeeCents,
        }).catch((err) => logError("[Asaas Webhook] Erro ao conferir as tarifas:", err)),
      );
    }
    // Pago depois de a cobranca sair do aberto (codigo antigo, pagamento em dobro):
    // a cobranca fica como estava; aviso ao dono e no registro de erros.
    if (result.conflict) {
      logWarn(
        `[Asaas Webhook] Pagamento ${payment.id} recebido de cobrança que não estava em aberto (${result.conflict}): a cobrança ficou como estava; o dono foi avisado na Auditoria.`,
      );
      await auditOnlinePaymentConflict(admin, paid, result.conflict);
      return { status: "processed", organizationId: paid.organizationId, outcome: `pagamento de aluno: cobrança não estava em aberto (${result.conflict})` };
    }
    // Na Auditoria uma vez por pagamento (o cartao avisa "confirmado" e depois "recebido").
    if (result.newlyPaid) await auditOnlinePaymentPaid(admin, paid);
    return {
      status: "processed",
      organizationId: paid.organizationId,
      outcome: result.newlyPaid ? "pagamento de aluno: baixa da cobrança" : "pagamento de aluno: saldo liberado",
    };
  }

  // Vencimento ou cancelamento do codigo de pagamento.
  if (event === "PAYMENT_OVERDUE") {
    await expireOnlinePaymentInDb(payment.id, "asaas");
    return { status: "processed", outcome: "pagamento de aluno: código vencido" };
  }
  if (event === "PAYMENT_DELETED") {
    await cancelOnlinePaymentByGatewayIdInDb(payment.id, "asaas");
    return { status: "processed", outcome: "pagamento de aluno: código removido" };
  }

  // Estorno parcial (feito no painel do parceiro): so a Auditoria (07/12/2026).
  if (event === "PAYMENT_PARTIALLY_REFUNDED") {
    const refunded = (payment.refunds ?? [])
      .filter((r) => r.status !== "CANCELLED")
      .reduce((sum, r) => sum + Math.round((r.value ?? 0) * 100), 0);
    const organizationId = await auditOnlinePaymentPartialRefund(admin, payment.id, refunded > 0 ? refunded : null);
    return organizationId
      ? { status: "processed", organizationId, outcome: "pagamento de aluno: estorno parcial (Auditoria)" }
      : { status: "ignored", outcome: `${event}: pagamento não encontrado` };
  }

  // Estorno negado (16/12/2026): sai de "em andamento" e o dono fica sabendo. O
  // Asaas confirma antes que o pagamento segue pago (aviso atrasado de um estorno
  // que depois foi aceito nao desfaz nada).
  if (event === "PAYMENT_REFUND_DENIED") {
    const verification = await verifyGatewayPaymentForWebhook(admin, payment);
    if (!verification.ok) return { status: "ignored", outcome: `estorno negado, mas o pagamento está ${verification.status} no Asaas` };
    const organizationId = await recordRefundDenied(admin, payment.id);
    return organizationId
      ? { status: "processed", organizationId, outcome: "pagamento de aluno: estorno negado (dono avisado)" }
      : { status: "ignored", outcome: `${event}: sem estorno em andamento` };
  }

  // Estorno e contestacao (doc product/25, urgencia): o app grava o aviso no pagamento
  // e avisa o dono (Auditoria, sino, topo e modal); a cobranca continua paga ate ele decidir.
  const dispute = disputeStatusOf(event);
  if (dispute) {
    const disputed = await markOnlinePaymentDisputeInDb(payment.id, "asaas", dispute);
    if (!disputed) {
      logWarn(`[Asaas Webhook] ${event} no pagamento ${payment.id} sem pagamento pago correspondente no GestaraHub.`);
      return { status: "ignored", outcome: `${event}: pagamento não encontrado` };
    }
    await auditOnlinePaymentDispute(admin, disputed);
    return { status: "processed", organizationId: disputed.organizationId, outcome: `pagamento de aluno: ${dispute} (dono avisado)` };
  }

  // Outros eventos (ex: PAYMENT_CREATED) sao reconhecidos sem erro.
  return { status: "ignored", outcome: event };
}

/** Evento do parceiro -> situacao de estorno ou contestacao gravada no pagamento. */
function disputeStatusOf(event: string): OnlinePaymentDisputeStatus | null {
  switch (event) {
    case "PAYMENT_REFUNDED":
      return "refunded";
    case "PAYMENT_REFUND_IN_PROGRESS":
      return "refund_in_progress";
    case "PAYMENT_CHARGEBACK_REQUESTED":
      return "chargeback_requested";
    case "PAYMENT_CHARGEBACK_DISPUTE":
      return "chargeback_dispute";
    case "PAYMENT_AWAITING_CHARGEBACK_REVERSAL":
      return "chargeback_reversal_pending";
    default:
      return null;
  }
}

/**
 * Pagamento do Plano GestaraHub (conta principal): `null` quando nao e do plano
 * (cobranca de aluno numa subconta), para seguir o fluxo de sempre.
 */
async function handlePlanPayment(event: AsaasWebhookPayload["event"], sent: AsaasPaymentResponse): Promise<boolean | null> {
  const admin = createSupabaseAdminClient();
  if (!sent.subscription && !decodePlanChangeReference(sent.externalReference)) return null;
  // O aviso nao e prova (revisao de seguranca de 21/12/2026): o segredo do
  // webhook e o mesmo em todas as subcontas, e quem tem a chave de uma subconta
  // pode apontar o webhook para si e ler o segredo. Vale o pagamento lido na
  // conta principal; sem ele la, nao e do plano.
  const payment = await planPaymentOnAsaas(sent.id);
  if (!payment) return null;
  const paid = (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") && PAID_STATUSES.has(payment.status);
  // Estorno ou contestacao no cartao de um pagamento do plano: volta ao Gratis
  // na hora (19/11/2026), so com a situacao do Asaas confirmando.
  const refunded =
    (event === "PAYMENT_REFUNDED" || event === "PAYMENT_PARTIALLY_REFUNDED" || event === "PAYMENT_CHARGEBACK_REQUESTED") &&
    REFUNDED_STATUSES.has(payment.status);
  if (refunded && (payment.subscription || decodePlanChangeReference(payment.externalReference))) {
    const result = await recordPlanPaymentRefunded(admin, payment, event === "PAYMENT_CHARGEBACK_REQUESTED" ? "chargeback" : "refund");
    // null: nao e do plano (cobranca de aluno), segue o fluxo da subconta.
    if (result !== null) return result;
  }
  if (decodePlanChangeReference(payment.externalReference)) {
    return paid ? recordPlanChangePaymentPaid(admin, payment) : false;
  }
  if (!payment.subscription) return null;
  try {
    if (paid) return Boolean(await recordSubscriptionPaymentPaid(admin, payment));
    if (event === "PAYMENT_CREATED" || event === "PAYMENT_OVERDUE") {
      return recordSubscriptionPaymentOpen(admin, payment, event === "PAYMENT_OVERDUE");
    }
    return false;
  } catch (error) {
    // Assinatura que a conta principal nao conhece (de uma subconta): nao e do plano.
    if (error instanceof AsaasApiError && error.status === 404) return null;
    throw error;
  }
}

const PAID_STATUSES = new Set<AsaasPaymentResponse["status"]>(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const REFUNDED_STATUSES = new Set<AsaasPaymentResponse["status"]>([
  "REFUNDED",
  "REFUND_REQUESTED",
  "REFUND_IN_PROGRESS",
  "CHARGEBACK_REQUESTED",
  "CHARGEBACK_DISPUTE",
  "AWAITING_CHARGEBACK_REVERSAL",
]);

/** Pagamento lido na conta principal; `null` quando nao existe la (cobranca de subconta ou id forjado). */
async function planPaymentOnAsaas(paymentId: string | undefined): Promise<AsaasPaymentResponse | null> {
  if (!paymentId || !/^[A-Za-z0-9_-]{1,64}$/.test(paymentId)) return null;
  try {
    return await getPayment(paymentId);
  } catch (error) {
    if (error instanceof AsaasApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

/** Assinatura do plano encerrada de verdade na conta principal; senao `null`. */
async function removedSubscriptionOnAsaas(subscriptionId: string) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(subscriptionId)) return null;
  try {
    const remote = await getSubscription(subscriptionId);
    return remote.deleted || remote.status !== "ACTIVE" ? remote : null;
  } catch (error) {
    if (error instanceof AsaasApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}
