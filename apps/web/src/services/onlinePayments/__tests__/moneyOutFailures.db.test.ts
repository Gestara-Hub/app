import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MoneyOutFailure } from "@gestarahub/contracts";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";

/**
 * Saque que falhou e estorno negado (16/12/2026): o dono ve no sino e recebe um
 * e-mail, uma vez so; o estorno negado sai de "em andamento".
 */

const email = vi.hoisted(() => ({ sendPlanNoticeEmail: vi.fn() }));
vi.mock("@/lib/email/ses", () => email);

const { recordTransferOutcome } = await import("../transferWebhook");
const { clearRefundFailure, recordRefundDenied } = await import("../moneyOutFailures");

const admin = adminClient();
let tenant: TestTenant;

async function failures(): Promise<MoneyOutFailure[] | undefined> {
  const { data } = await admin.from("organizations").select("settings").eq("id", tenant.organizationId).single();
  return (data?.settings as { onlinePayments?: { moneyOutFailures?: MoneyOutFailure[] } })?.onlinePayments?.moneyOutFailures;
}

beforeEach(async () => {
  vi.clearAllMocks();
  email.sendPlanNoticeEmail.mockResolvedValue({ ok: true });
  tenant = await createTestTenant();
});

afterEach(async () => {
  await tenant.remove();
});

describe("saque que falhou", () => {
  it("avisa uma vez por saque e o próximo saque que sai limpa o aviso", async () => {
    const [first, second] = [`tra_${randomUUID()}`, `tra_${randomUUID()}`];
    for (const id of [first, second]) {
      await admin
        .from("gateway_outflows")
        .insert({ organization_id: tenant.organizationId, kind: "transfer", amount_cents: 10_000, gateway_operation_id: id })
        .throwOnError();
    }
    expect(await recordTransferOutcome(admin, "TRANSFER_FAILED", { id: first })).toBe(tenant.organizationId);
    const sent = email.sendPlanNoticeEmail.mock.calls.length;
    expect(sent).toBeGreaterThan(0);
    expect(email.sendPlanNoticeEmail.mock.calls[0][0]).toMatchObject({ title: "Saque não concluído" });
    await recordTransferOutcome(admin, "TRANSFER_FAILED", { id: first });
    expect(await failures()).toMatchObject([{ id: first, kind: "withdrawal", amountCents: 10_000 }]);
    expect(email.sendPlanNoticeEmail).toHaveBeenCalledTimes(sent);

    await recordTransferOutcome(admin, "TRANSFER_DONE", { id: second });
    expect(await failures()).toEqual([]);
  });
});

describe("estorno negado", () => {
  const gatewayId = () => `pay_${randomUUID()}`;

  async function paidWithRefund(id: string, over: Record<string, unknown> = {}) {
    const org = tenant.organizationId;
    const [studentId, chargeId] = [randomUUID(), randomUUID()];
    await admin.from("clients").insert({ id: studentId, organization_id: org, name: "Ana", phone: "11977770000", status: "active" }).throwOnError();
    await admin
      .from("charges")
      .insert({ id: chargeId, organization_id: org, student_id: studentId, kind: "extra", description: "Kimono", due_date: "2026-10-30", amount_cents: 15000, status: "paid", paid_at: new Date().toISOString(), paid_via: "online" })
      .throwOnError();
    await admin
      .from("online_payments")
      .insert({
        id: randomUUID(), organization_id: org, charge_id: chargeId, client_id: studentId, method: "pix", status: "paid",
        amount_cents: 15000, net_amount_cents: 15000, gateway_provider: "asaas", gateway_payment_id: id,
        expires_at: new Date().toISOString(), paid_at: new Date().toISOString(),
        dispute_status: "refund_in_progress", disputed_at: new Date().toISOString(), ...over,
      })
      .throwOnError();
  }

  const disputeOf = async (id: string) =>
    (await admin.from("online_payments").select("dispute_status").eq("gateway_payment_id", id).single()).data?.dispute_status;

  it("sai de \"em andamento\", avisa o dono, e o aviso repetido não faz nada", async () => {
    const id = gatewayId();
    await paidWithRefund(id);
    expect(await recordRefundDenied(admin, id)).toBe(tenant.organizationId);
    expect(await disputeOf(id)).toBeNull();
    expect(await failures()).toMatchObject([{ id, kind: "refund", amountCents: 15000 }]);
    expect((await failures())?.[0].chargeHandled).toBeUndefined();
    expect(await recordRefundDenied(admin, id)).toBeNull();

    // Pedido de novo e aceito: o aviso sai.
    await clearRefundFailure(admin, tenant.organizationId, id);
    expect(await failures()).toEqual([]);
  });

  it("cobrança já resolvida contando com o estorno: avisa para conferir", async () => {
    const id = gatewayId();
    await paidWithRefund(id, { refund_handled_at: new Date().toISOString() });
    await recordRefundDenied(admin, id);
    expect(await failures()).toMatchObject([{ id, chargeHandled: true }]);
  });

  it("estorno que já foi feito não é desfeito", async () => {
    const id = gatewayId();
    await paidWithRefund(id, { dispute_status: "refunded" });
    expect(await recordRefundDenied(admin, id)).toBeNull();
    expect(await disputeOf(id)).toBe("refunded");
  });
});
