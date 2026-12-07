import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { billingService, findChargeByTransactionCode } from "@/services/billing";
import { createPlan, enrollStudent, resetAcademy } from "@/test/academy";

// Codigo do comprovante no pagamento manual (07/12/2026, doc product/15).
// Hoje = 22/09/2026 (src/test/setup.ts).

async function openCharge(name = "Ana Souza") {
  const plan = await createPlan("monthly", 15000);
  const s = await enrollStudent({ plan, startDate: "2026-09-20", name });
  const [charge] = await billingService.listCharges({ studentId: s.id });
  return charge.id;
}

describe("codigo do comprovante", () => {
  beforeEach(() => resetAcademy());

  it("grava o codigo sem espacos nas pontas e some ao desfazer o pagamento", async () => {
    const id = await openCharge();
    const paid = await billingService.markPaid(id, "card", { transactionCode: "  123456 " });
    expect(paid.transactionCode).toBe("123456");
    const undone = await billingService.markPending(id);
    expect(undone.transactionCode).toBeUndefined();
  });

  it("codigo vazio nao grava nada", async () => {
    const id = await openCharge();
    const paid = await billingService.markPaid(id, "pix", { transactionCode: "   " });
    expect(paid.transactionCode).toBeUndefined();
  });

  it("recusa codigo longo demais", async () => {
    const id = await openCharge();
    await expect(billingService.markPaid(id, "card", { transactionCode: "9".repeat(61) })).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("o estorno leva o codigo para o registro da devolucao", async () => {
    const id = await openCharge();
    await billingService.markPaid(id, "card", { transactionCode: "AUT77" });
    const refunded = await billingService.refundCharge({ chargeId: id, outcome: "closed", method: "card" });
    expect(refunded.transactionCode).toBeUndefined();
    expect(refunded.refunds?.[0].paidTransactionCode).toBe("AUT77");
  });

  it("acha outro pagamento com o mesmo codigo, sem diferenciar maiusculas", async () => {
    const first = await openCharge("Ana Souza");
    await billingService.markPaid(first, "card", { transactionCode: "abc123" });
    const second = await openCharge("Bruno Lima");
    const match = await findChargeByTransactionCode("ABC123", second);
    expect(match?.chargeId).toBe(first);
    expect(match?.studentName).toBe(store.clients.find((c) => c.name === "Ana Souza")?.name);
    expect(await findChargeByTransactionCode("ABC123", first)).toBeNull();
  });
});
