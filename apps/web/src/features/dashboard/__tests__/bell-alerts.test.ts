import { describe, expect, it } from "vitest";
import type { Subscription, WhatsAppConnectionView } from "@gestarahub/contracts";
import { metaHealthBellAlert, planBellAlert } from "../bell-alerts";

// Sino: avisos do plano (os leves; os de plano caindo ficam fixos no topo). Hoje e terca 22/09/2026.

const TODAY = "2026-09-22";
const PRO: Subscription = { tier: "pro", interval: "monthly", status: "active", paymentMethod: "pix", renewsOn: "2026-10-12" };

describe("aviso do plano no sino", () => {
  it("renova em 2 dias (Pix): avisa e leva ao plano", () => {
    expect(planBellAlert({ ...PRO, renewsOn: "2026-09-24" }, TODAY)).toMatchObject({
      kind: "plan",
      title: "Seu plano renova em 24/09",
      href: "/settings?tab=plano",
      action: "Ver o plano",
    });
  });

  it("quem paga o plano abre o Pix direto do sino", () => {
    expect(planBellAlert({ ...PRO, renewsOn: "2026-09-24" }, TODAY, true)).toMatchObject({ href: "?pay=plan", action: "Pagar agora" });
  });

  it("pagamento pendente no dia da renovação", () => {
    expect(planBellAlert({ ...PRO, renewsOn: TODAY }, TODAY)).toMatchObject({ title: "Pagamento do plano pendente", tone: "warning" });
  });

  it("plano caindo ou já de volta ao Grátis fica no aviso fixo, não no sino", () => {
    expect(planBellAlert({ ...PRO, renewsOn: "2026-09-19" }, TODAY)).toBeNull();
    expect(planBellAlert({ tier: "free", revertedFrom: { tier: "pro", on: "2026-09-10" } }, TODAY)).toBeNull();
  });

  it("assinatura encerrada leva aos planos", () => {
    const closed: Subscription = { tier: "free", closedFrom: { tier: "pro", renewsOn: "2026-08-20", on: "2026-09-20" } };
    expect(planBellAlert(closed, TODAY)).toMatchObject({ title: "A assinatura do plano foi encerrada", href: "/plans" });
  });

  it("sem renovação perto ou com o Grátis marcado (cortesia), nada", () => {
    expect(planBellAlert(PRO, TODAY)).toBeNull();
    expect(
      planBellAlert({ ...PRO, renewsOn: "2026-09-24", scheduledChange: { tier: "free", effectiveOn: "2026-09-24" } }, TODAY),
    ).toBeNull();
    expect(planBellAlert(undefined, TODAY)).toBeNull();
  });
});

const CONNECTED: WhatsAppConnectionView = {
  organizationId: "org",
  officialStatus: "connected",
  allowedSendHours: { start: "08:00", end: "20:00" },
  monthlyQuota: { used: 0, included: 0 },
  mode: "official",
  canUseOfficial: true,
  officialAvailable: true,
};
const health = (over: Partial<NonNullable<WhatsAppConnectionView["metaHealth"]>>) => ({
  ...CONNECTED,
  metaHealth: { checkedAt: "2026-09-22T12:00:00.000Z", sendState: "available" as const, paymentBlocked: false, issues: [], ...over },
});

describe("aviso da situação na Meta no sino (doc technical/07 §1.6)", () => {
  it("sem pagamento: urgente, fixo no topo e leva à Conexão", () => {
    expect(metaHealthBellAlert(health({ sendState: "blocked", paymentBlocked: true }))).toMatchObject({
      key: "messages:meta:payment",
      title: "WhatsApp automático bloqueado pela Meta",
      text: "Cadastre um cartão na sua conta do WhatsApp na Meta.",
      tone: "danger",
      pinned: true,
      href: "/communication?tab=connection",
    });
  });

  it("bloqueado por outro motivo: atenção", () => {
    expect(metaHealthBellAlert(health({ sendState: "blocked" }))).toMatchObject({ key: "messages:meta:blocked", tone: "warning" });
  });

  it("liberado, sem consulta ou sem o número conectado: nada", () => {
    expect(metaHealthBellAlert(health({ nameStatus: "pending_review" }))).toBeNull();
    expect(metaHealthBellAlert(CONNECTED)).toBeNull();
    expect(metaHealthBellAlert({ ...health({ paymentBlocked: true }), officialStatus: "not_connected" })).toBeNull();
    expect(metaHealthBellAlert(undefined)).toBeNull();
  });
});

// Niveis e urgencia (doc product/25, "Níveis, urgência e novos lembretes", 09/11/2026).
import type { ExpiringPersonDocument, OnlinePayment } from "@gestarahub/contracts";
import { apiKeyInvalidBellAlert, disputeBellAlerts, documentBellAlerts, gatewayRejectedBellAlert, moneyOutFailureBellAlerts, accountNoticeBellAlerts } from "../bell-alerts";
import { keysToRing, newAttentionKeys, seenKeysAfterOpening } from "../bell-pulse";

const PAID: OnlinePayment = {
  id: "op-1",
  chargeId: "ch-1",
  method: "pix",
  amountCents: 15000,
  status: "paid",
  expiresAt: "2026-09-30T00:00:00.000Z",
  createdAt: "2026-09-20T12:00:00.000Z",
} as OnlinePayment;

describe("urgência: estorno, contestação e parceiro", () => {
  it("estorno ou contestação: urgente, fixo no topo e com modal, com o aluno e o valor", () => {
    const alerts = disputeBellAlerts(
      [
        { ...PAID, disputeStatus: "refunded", disputedAt: "2026-09-21T10:00:00.000Z" },
        { ...PAID, id: "op-2", chargeId: "ch-2", disputeStatus: "chargeback_requested", disputedAt: "2026-09-22T10:00:00.000Z" },
        { ...PAID, id: "op-3" },
      ],
      (chargeId) => (chargeId === "ch-1" ? { studentName: "Ana", competence: "2026-09" } : undefined),
    );
    expect(alerts.map((a) => a.title)).toEqual(["Contestação de pagamento", "Pagamento estornado · Ana"]);
    expect(alerts[0]).toMatchObject({ tone: "danger", pinned: true, modal: true, href: "/online-payments" });
    // Estorno (26/11/2026): "Resolver" abre a cobranca em Cobrancas para reabrir ou encerrar.
    expect(alerts[1]).toMatchObject({ tone: "danger", pinned: true, modal: true, action: "Resolver" });
    expect(alerts[1].href).toBe("/classes/billing?status=all&refund=ch-1&month=2026-09");
    expect(alerts[1].text).toContain("R$ 150,00".replace(" ", " "));
  });

  it("estorno já resolvido na cobrança: o aviso some; contestação continua", () => {
    const alerts = disputeBellAlerts(
      [
        { ...PAID, disputeStatus: "refunded", refundHandledAt: "2026-09-21T11:00:00.000Z" },
        { ...PAID, id: "op-2", disputeStatus: "chargeback_requested", refundHandledAt: "2026-09-21T11:00:00.000Z" },
      ],
      () => undefined,
    );
    expect(alerts.map((a) => a.key)).toEqual(["dispute:op-2:chargeback_requested"]);
  });

  it("pagamento online recusado pelo parceiro: urgente; aprovado ou desligado, nada", () => {
    expect(gatewayRejectedBellAlert({ enabled: true, gatewayStatus: "rejected" } as never)).toMatchObject({ tone: "danger", pinned: true, modal: true });
    expect(gatewayRejectedBellAlert({ enabled: true, gatewayStatus: "approved" } as never)).toBeNull();
    expect(gatewayRejectedBellAlert({ enabled: false, gatewayStatus: "rejected" } as never)).toBeNull();
  });

  it("chave da conta de recebimento sem valer: urgente, fixo e com modal; valendo ou desligado, nada (27/11/2026)", () => {
    const invalid = { enabled: true, apiKeyStatus: { state: "invalid", reason: "expired", updatedAt: "2026-09-22T10:00:00.000Z" } } as never;
    expect(apiKeyInvalidBellAlert(invalid)).toMatchObject({ title: "Recebimento online parado", tone: "danger", pinned: true, modal: true });
    expect(apiKeyInvalidBellAlert({ enabled: true, apiKeyStatus: { state: "valid", updatedAt: "x" } } as never)).toBeNull();
    expect(apiKeyInvalidBellAlert({ enabled: false, apiKeyStatus: { state: "invalid", updatedAt: "x" } } as never)).toBeNull();
  });

  it("dados da conta a confirmar e saldo bloqueado (19/12/2026)", () => {
    const soon = accountNoticeBellAlerts({
      enabled: true,
      commercialInfoExpiration: { scheduledDate: "2026-10-30", expired: false, at: "2026-09-20T10:00:00.000Z" },
      balanceBlocks: [{ id: "evt_1", reason: "pix_dispute", amountCents: 15050, at: "2026-09-21T10:00:00.000Z" }],
    } as never);
    expect(soon.map((a) => [a.title, a.tone, a.pinned ?? false])).toEqual([
      ["Confirme os dados da conta de recebimento", "warning", false],
      ["Valor bloqueado no saldo", "warning", false],
    ]);
    expect(soon[0].text).toContain("até 30/10");
    expect(soon[1].text).toMatch(/R\$\s150,50 ficou bloqueado por uma contestação de Pix/);

    const [expired] = accountNoticeBellAlerts({
      enabled: true,
      commercialInfoExpiration: { scheduledDate: "2026-10-30", expired: true, at: "2026-10-30T10:00:00.000Z" },
    } as never);
    expect(expired).toMatchObject({ title: "Pix e link de pagamento parados", tone: "danger", pinned: true, modal: true });
    expect(accountNoticeBellAlerts(undefined)).toEqual([]);
  });

  it("saque que falhou e estorno negado: atenção por 7 dias (16/12/2026)", () => {
    const failures = [
      { id: "tra_1", kind: "withdrawal", amountCents: 10000, at: "2026-09-22T10:00:00.000Z" },
      { id: "pay_1", kind: "refund", amountCents: 15000, at: "2026-09-20T10:00:00.000Z", chargeHandled: true },
      { id: "tra_0", kind: "withdrawal", amountCents: 5000, at: "2026-09-10T10:00:00.000Z" },
    ];
    const alerts = moneyOutFailureBellAlerts({ enabled: true, moneyOutFailures: failures } as never, "2026-09-22");
    expect(alerts.map((a) => [a.title, a.tone, a.href])).toEqual([
      ["Saque não concluído", "warning", "/online-payments"],
      ["Estorno negado", "warning", "/classes/billing?status=all"],
    ]);
    expect(alerts[1].text).toContain("combine a devolução com o aluno");
    expect(moneyOutFailureBellAlerts(undefined, "2026-09-22")).toEqual([]);
  });

  it("documento de saúde vencido de aluno: urgente e fixo; os demais, atenção", () => {
    const doc = (over: Partial<ExpiringPersonDocument>): ExpiringPersonDocument => ({
      id: "d1",
      ownerKind: "client",
      kind: "medical_certificate",
      ownerId: "c1",
      ownerName: "Ana",
      label: "Atestado médico",
      expiresOn: "2026-09-10",
      expiry: "expired",
      daysToExpire: -12,
      ...over,
    });
    expect(documentBellAlerts([doc({})])[0]).toMatchObject({ tone: "danger", pinned: true });
    expect(documentBellAlerts([doc({ kind: "liability_waiver", label: "Termo" })])[0]).toMatchObject({ tone: "warning" });
    expect(documentBellAlerts([doc({ expiry: "expiring", daysToExpire: 5 })])[0].pinned).toBeUndefined();
  });
});

describe("pulsar do sino", () => {
  it("pulsa só com chave nova desde a última abertura; abrir guarda as atuais", () => {
    expect(newAttentionKeys(["a", "b"], undefined)).toEqual(["a", "b"]);
    expect(newAttentionKeys(["a", "b"], ["a"])).toEqual(["b"]);
    expect(newAttentionKeys(["a"], ["a", "b"])).toEqual([]);
    expect(seenKeysAfterOpening(["a", "a", "b"])).toEqual(["a", "b"]);
    expect(seenKeysAfterOpening(Array.from({ length: 400 }, (_, i) => `k${i}`))).toHaveLength(300);
  });

  it("som: toca só o item que ainda não tocou neste aparelho (12/11/2026)", () => {
    expect(keysToRing(["a", "b"], [])).toEqual(["a", "b"]);
    expect(keysToRing(["a", "b"], ["a"])).toEqual(["b"]);
    expect(keysToRing(["a"], ["a", "b"])).toEqual([]);
  });
});
