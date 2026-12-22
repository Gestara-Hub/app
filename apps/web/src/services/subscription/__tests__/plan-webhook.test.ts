import { beforeEach, describe, expect, it, vi } from "vitest";

// Webhook do Asaas (doc product/13 §6): cobrancas do Plano GestaraHub vao para
// a assinatura; as de aluno (subconta) seguem o fluxo de sempre.

const plan = vi.hoisted(() => ({
  recordPlanChangePaymentPaid: vi.fn(),
  recordSubscriptionPaymentOpen: vi.fn(),
  recordSubscriptionPaymentPaid: vi.fn(),
  recordSubscriptionRemoved: vi.fn(),
}));
const settlement = vi.hoisted(() => ({ settleAsaasPayment: vi.fn() }));
const runs = vi.hoisted(() => ({ beginWebhookEvent: vi.fn(), finishWebhookEvent: vi.fn() }));
const audit = vi.hoisted(() => ({ auditOnlinePaymentPaid: vi.fn(), auditOnlinePaymentPartialRefund: vi.fn() }));

vi.mock("@/services/server/subscriptionPlan", () => plan);
vi.mock("@/services/onlinePayments/asaasSettlement", () => settlement);
vi.mock("@/services/onlinePayments/onlinePaymentsWebhook", () => ({
  expireOnlinePaymentInDb: vi.fn(),
  cancelOnlinePaymentByGatewayIdInDb: vi.fn(),
}));
const gateway = vi.hoisted(() => ({
  recheckFeesAfterPayment: vi.fn(async () => undefined),
  verifyGatewayPaymentForWebhook: vi.fn(async (_admin: unknown, p: unknown) => ({ ok: true as const, payment: p })),
}));
vi.mock("@/services/onlinePayments/gateway", () => gateway);
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/services/server/backgroundRuns", () => runs);
// `after` so existe numa requisicao do Next: aqui roda na hora.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => void fn(),
}));
vi.mock("@/services/onlinePayments/onlinePaymentAudit", () => audit);
const accountStatus = vi.hoisted(() => ({ recordAccountStatusFromWebhook: vi.fn() }));
vi.mock("@/services/onlinePayments/accountStatus", () => accountStatus);
const notices = vi.hoisted(() => ({ recordBalanceEvent: vi.fn(), recordCommercialInfoExpiration: vi.fn() }));
vi.mock("@/services/onlinePayments/accountNotices", () => notices);
const apiKey = vi.hoisted(() => ({ recordApiKeyEvent: vi.fn() }));
const transfers = vi.hoisted(() => ({ recordTransferOutcome: vi.fn() }));
vi.mock("@/services/onlinePayments/transferWebhook", () => transfers);
const failures = vi.hoisted(() => ({ recordRefundDenied: vi.fn() }));
vi.mock("@/services/onlinePayments/moneyOutFailures", () => failures);
vi.mock("@/services/onlinePayments/apiKeyHealth", () => apiKey);
vi.mock("@/lib/log", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/log")>()),
  reportError: vi.fn(async () => "CODIGO01"),
}));

// Reconsulta na conta principal (21/12/2026): o que o Asaas devolve para cada id.
const remote = vi.hoisted(() => ({ payments: {} as Record<string, unknown>, subscriptions: {} as Record<string, unknown> }));
vi.mock("@/lib/asaas", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/asaas")>();
  return {
    ...real,
    getPayment: vi.fn(async (id: string) => {
      if (remote.payments[id]) return remote.payments[id];
      throw new real.AsaasApiError("Não encontrado", 404);
    }),
    getSubscription: vi.fn(async (id: string) => {
      if (remote.subscriptions[id]) return remote.subscriptions[id];
      throw new real.AsaasApiError("Não encontrado", 404);
    }),
  };
});

const { AsaasApiError } = await import("@/lib/asaas");
const { POST } = await import("@/app/api/webhooks/asaas/route");

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/webhooks/asaas", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ASAAS_WEBHOOK_SECRET;
  settlement.settleAsaasPayment.mockResolvedValue(null);
  gateway.verifyGatewayPaymentForWebhook.mockImplementation(async (_admin: unknown, p: unknown) => ({ ok: true as const, payment: p }));
  runs.beginWebhookEvent.mockResolvedValue({ id: "linha-1", duplicate: false });
  remote.payments = {
    pay_1: { id: "pay_1", subscription: "sub_1", dueDate: "2026-11-13", status: "RECEIVED" },
    pay_2: { id: "pay_2", externalReference: "plan-change:org:scale:monthly", status: "CONFIRMED" },
    pay_3: { id: "pay_3", subscription: "sub_1", dueDate: "2026-11-13", status: "OVERDUE" },
  };
  remote.subscriptions = { sub_1: { id: "sub_1", deleted: true, status: "INACTIVE" } };
});

describe("webhook do Asaas e o Plano GestaraHub", () => {
  it("renovação paga vai para a assinatura, não para as cobranças de aluno", async () => {
    plan.recordSubscriptionPaymentPaid.mockResolvedValue({ organizationId: "org" });
    const res = await post({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1", dueDate: "2026-11-13" } });
    expect(await res.json()).toMatchObject({ processed: true });
    expect(plan.recordSubscriptionPaymentPaid).toHaveBeenCalled();
    expect(settlement.settleAsaasPayment).not.toHaveBeenCalled();
  });

  it("diferença do upgrade paga liga a troca", async () => {
    plan.recordPlanChangePaymentPaid.mockResolvedValue(true);
    await post({ event: "PAYMENT_CONFIRMED", payment: { id: "pay_2", externalReference: "plan-change:org:scale:monthly" } });
    expect(plan.recordPlanChangePaymentPaid).toHaveBeenCalled();
    expect(settlement.settleAsaasPayment).not.toHaveBeenCalled();
  });

  it("renovação vencida guarda a cobrança em aberto", async () => {
    plan.recordSubscriptionPaymentOpen.mockResolvedValue(true);
    await post({ event: "PAYMENT_OVERDUE", payment: { id: "pay_3", subscription: "sub_1", dueDate: "2026-11-13" } });
    expect(plan.recordSubscriptionPaymentOpen).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "pay_3" }), true);
  });

  it("cobrança de aluno (sem assinatura) segue o fluxo de sempre", async () => {
    await post({ event: "PAYMENT_RECEIVED", payment: { id: "pay_4" } });
    expect(settlement.settleAsaasPayment).toHaveBeenCalled();
    expect(plan.recordSubscriptionPaymentPaid).not.toHaveBeenCalled();
  });

  it("assinatura que a conta principal não conhece também segue o fluxo de sempre", async () => {
    plan.recordSubscriptionPaymentPaid.mockRejectedValue(new AsaasApiError("Não encontrado", 404));
    await post({ event: "PAYMENT_RECEIVED", payment: { id: "pay_5", subscription: "sub_de_subconta" } });
    expect(settlement.settleAsaasPayment).toHaveBeenCalled();
  });

  it("assinatura removida direto no Asaas avisa o plano", async () => {
    plan.recordSubscriptionRemoved.mockResolvedValue(true);
    const res = await post({ event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1" } });
    expect(await res.json()).toMatchObject({ processed: true });
    expect(plan.recordSubscriptionRemoved).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "sub_1" }));
  });

  it("aviso forjado (21/12/2026): vale o que a conta principal diz, não o conteúdo do aviso", async () => {
    // Pago no aviso, em aberto no Asaas: não renova.
    remote.payments.pay_9 = { id: "pay_9", subscription: "sub_1", dueDate: "2026-11-13", status: "PENDING" };
    await post({ event: "PAYMENT_RECEIVED", payment: { id: "pay_9", subscription: "sub_1", dueDate: "2099-01-01" } });
    expect(plan.recordSubscriptionPaymentPaid).not.toHaveBeenCalled();

    // Pago de verdade: a data é a do Asaas, não a do aviso.
    plan.recordSubscriptionPaymentPaid.mockResolvedValue({ organizationId: "org" });
    await post({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1", dueDate: "2099-01-01" } });
    expect(plan.recordSubscriptionPaymentPaid).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ dueDate: "2026-11-13" }));

    // Assinatura ativa no Asaas: o aviso de removida é ignorado.
    remote.subscriptions.sub_2 = { id: "sub_2", status: "ACTIVE" };
    await post({ event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_2" } });
    expect(plan.recordSubscriptionRemoved).not.toHaveBeenCalled();
  });

  it("aviso repetido, já tratado, só é reconhecido", async () => {
    runs.beginWebhookEvent.mockResolvedValue({ id: "linha-1", duplicate: true });
    const res = await post({ id: "evt_1", event: "PAYMENT_RECEIVED", payment: { id: "pay_6" } });
    expect(await res.json()).toMatchObject({ duplicate: true });
    expect(settlement.settleAsaasPayment).not.toHaveBeenCalled();
    expect(runs.beginWebhookEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ eventId: "evt_1" }));
  });

  it("pagamento de aluno: baixa, Auditoria uma vez e o aviso registrado", async () => {
    settlement.settleAsaasPayment.mockResolvedValue({
      payment: { organizationId: "org", amountCents: 15000 },
      chargeId: "c1",
      newlyPaid: true,
    });
    await post({ id: "evt_2", event: "PAYMENT_RECEIVED", payment: { id: "pay_7" } });
    expect(audit.auditOnlinePaymentPaid).toHaveBeenCalledTimes(1);
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(
      expect.anything(),
      "linha-1",
      expect.objectContaining({ status: "processed", organizationId: "org" }),
    );

    // O mesmo pagamento avisado de novo (cartao: "recebido" depois de "confirmado").
    settlement.settleAsaasPayment.mockResolvedValue({ payment: { organizationId: "org" }, chargeId: "c1", newlyPaid: false });
    await post({ id: "evt_3", event: "PAYMENT_RECEIVED", payment: { id: "pay_7" } });
    expect(audit.auditOnlinePaymentPaid).toHaveBeenCalledTimes(1);
  });

  it("falha: responde 500 (o Asaas tenta de novo) e o aviso fica com o código do erro", async () => {
    settlement.settleAsaasPayment.mockRejectedValue(new Error("banco fora"));
    const res = await post({ id: "evt_4", event: "PAYMENT_RECEIVED", payment: { id: "pay_8" } });
    expect(res.status).toBe(500);
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(
      expect.anything(),
      "linha-1",
      { status: "failed", errorReference: "CODIGO01" },
    );
  });

  it("pagamento de aluno não confirmado na reconferência do Asaas é ignorado sem dar baixa", async () => {
    gateway.verifyGatewayPaymentForWebhook.mockResolvedValueOnce({ ok: false, status: "PENDING" } as never);
    const res = await post({ id: "evt_fake", event: "PAYMENT_RECEIVED", payment: { id: "pay_fake" } });
    expect(await res.json()).toMatchObject({ processed: false });
    expect(settlement.settleAsaasPayment).not.toHaveBeenCalled();
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(
      expect.anything(),
      "linha-1",
      expect.objectContaining({ status: "ignored" }),
    );
  });

  it("aviso que a rota ainda não trata (pague contas): 200 e registrado como ignorado, sem pausar a fila", async () => {
    const res = await post({ id: "evt_1", event: "BILL_CREATED", bill: { id: "bill_1" } });
    expect(res.status).toBe(200);
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(
      expect.anything(),
      "linha-1",
      expect.objectContaining({ status: "ignored", outcome: "BILL_CREATED: ainda não tratado" }),
    );
  });

  it("estorno parcial de aluno (07/12/2026): soma os estornos não cancelados e vai para a Auditoria", async () => {
    audit.auditOnlinePaymentPartialRefund.mockResolvedValue("org_1");
    const res = await post({
      id: "evt_1",
      event: "PAYMENT_PARTIALLY_REFUNDED",
      payment: { id: "pay_1", value: 100, refunds: [{ status: "DONE", value: 30 }, { status: "CANCELLED", value: 50 }] },
    });
    expect(res.status).toBe(200);
    expect(audit.auditOnlinePaymentPartialRefund).toHaveBeenCalledWith(expect.anything(), "pay_1", 3000);
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(
      expect.anything(),
      "linha-1",
      expect.objectContaining({ status: "processed", organizationId: "org_1" }),
    );
  });

  it("estorno negado (16/12/2026): confere no Asaas e avisa o dono; se o estorno valeu, ignora", async () => {
    failures.recordRefundDenied.mockResolvedValue("org_1");
    const denied = { id: "evt_1", event: "PAYMENT_REFUND_DENIED", payment: { id: "pay_1", status: "RECEIVED" } };
    expect(await (await post(denied)).json()).toMatchObject({ processed: true });
    expect(failures.recordRefundDenied).toHaveBeenCalledWith(expect.anything(), "pay_1");

    failures.recordRefundDenied.mockClear();
    gateway.verifyGatewayPaymentForWebhook.mockResolvedValueOnce({ ok: false, status: "REFUNDED" } as never);
    expect(await (await post(denied)).json()).toMatchObject({ processed: false });
    expect(failures.recordRefundDenied).not.toHaveBeenCalled();
  });

  it("dados da conta a confirmar e saldo bloqueado (19/12/2026): vão para o espaço da conta", async () => {
    notices.recordCommercialInfoExpiration.mockResolvedValue("org_1");
    const soon = await post({
      id: "evt_c",
      event: "ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRING_SOON",
      account: { id: "acc_1" },
      accountStatus: { general: "APPROVED", commercialInfo: "APPROVED" },
      additionalInfo: { scheduledDate: "2027-01-28" },
    });
    expect(await soon.json()).toMatchObject({ processed: true });
    expect(notices.recordCommercialInfoExpiration).toHaveBeenCalledWith(
      expect.anything(),
      "acc_1",
      "ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRING_SOON",
      "2027-01-28",
    );
    // Nao passa pela situacao geral (que segue "aprovada" mesmo vencida).
    expect(accountStatus.recordAccountStatusFromWebhook).not.toHaveBeenCalled();

    notices.recordBalanceEvent.mockResolvedValue("org_1");
    const blocked = await post({
      id: "evt_b",
      event: "BALANCE_VALUE_BLOCKED",
      account: { id: "acc_1", ownerId: null },
      balanceData: { value: 150.5, type: "PIX_INFRACTION", paymentId: "pay_9" },
    });
    expect(await blocked.json()).toMatchObject({ processed: true });
    expect(notices.recordBalanceEvent).toHaveBeenCalledWith(expect.anything(), "acc_1", {
      eventId: "evt_b",
      blocked: true,
      value: 150.5,
      type: "PIX_INFRACTION",
      paymentId: "pay_9",
    });
  });

  it("situação do saque (07/12/2026): vai para a Auditoria do espaço que pediu", async () => {
    transfers.recordTransferOutcome.mockResolvedValue("org_1");
    const res = await post({ id: "evt_1", event: "TRANSFER_DONE", transfer: { id: "tra_1", status: "DONE", value: 100 } });
    expect(res.status).toBe(200);
    expect(transfers.recordTransferOutcome).toHaveBeenCalledWith(expect.anything(), "TRANSFER_DONE", expect.objectContaining({ id: "tra_1" }));
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(
      expect.anything(),
      "linha-1",
      expect.objectContaining({ status: "processed", organizationId: "org_1" }),
    );
  });

  it("saque feito fora do app: 200 e ignorado", async () => {
    transfers.recordTransferOutcome.mockResolvedValue(null);
    const res = await post({ id: "evt_1", event: "TRANSFER_FAILED", transfer: { id: "tra_2", status: "FAILED" } });
    expect(res.status).toBe(200);
    expect(runs.finishWebhookEvent).toHaveBeenCalledWith(expect.anything(), "linha-1", expect.objectContaining({ status: "ignored" }));
  });

  it("chave de API da subconta (27/11/2026): vai para a situação da chave do espaço", async () => {
    apiKey.recordApiKeyEvent.mockResolvedValue({ organizationId: "org_1", outcome: "chave da subconta expirou" });
    const token = await post({ id: "evt_2", event: "ACCESS_TOKEN_EXPIRED", account: { id: "acc_1" }, accessToken: { id: "tok_1" } });
    expect(token.status).toBe(200);
    expect(await token.json()).toMatchObject({ processed: true });
    expect(apiKey.recordApiKeyEvent).toHaveBeenCalledWith(expect.anything(), "acc_1", "ACCESS_TOKEN_EXPIRED", { id: "tok_1" });
    expect(accountStatus.recordAccountStatusFromWebhook).not.toHaveBeenCalled();
  });

  it("token por subconta (22/12/2026): a URL com ?space= só aceita o token daquele espaço", async () => {
    process.env.ASAAS_WEBHOOK_SECRET = "segredo-geral";
    const { asaasSubaccountWebhookToken } = await import("@/lib/security/webhook-signature");
    const call = (url: string, token: string) =>
      POST(
        new Request(url, {
          method: "POST",
          headers: { "asaas-access-token": token },
          body: JSON.stringify({ event: "PAYMENT_CREATED" }),
        }),
      );
    const base = "http://localhost/api/webhooks/asaas";
    expect((await call(`${base}?space=org-a`, asaasSubaccountWebhookToken("segredo-geral", "org-a"))).status).toBe(200);
    // Token de outro espaco, ou o segredo geral, na URL de uma subconta: recusa.
    expect((await call(`${base}?space=org-a`, asaasSubaccountWebhookToken("segredo-geral", "org-b"))).status).toBe(401);
    expect((await call(`${base}?space=org-a`, "segredo-geral")).status).toBe(401);
    // Conta principal (sem ?space=): o segredo geral.
    expect((await call(base, "segredo-geral")).status).toBe(200);
    expect((await call(base, asaasSubaccountWebhookToken("segredo-geral", "org-a"))).status).toBe(401);
  });

  it("sem o nome do evento: recusa", async () => {
    const res = await post({ payment: { id: "pay_x" } });
    expect(res.status).toBe(400);
  });

  it("análise da conta: vai para a situação do espaço", async () => {
    accountStatus.recordAccountStatusFromWebhook.mockResolvedValue("org_1");
    const res = await post({
      id: "evt_3",
      event: "ACCOUNT_STATUS_GENERAL_APPROVAL_APPROVED",
      account: { id: "acc_1", ownerId: null },
      accountStatus: { general: "APPROVED", documentation: "APPROVED" },
    });
    expect(await res.json()).toMatchObject({ processed: true });
    expect(accountStatus.recordAccountStatusFromWebhook).toHaveBeenCalledWith(expect.anything(), "acc_1", {
      general: "APPROVED",
      documentation: "APPROVED",
    });
  });
});
