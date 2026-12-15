import type { Charge, Client } from "@gestarahub/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { onlinePaymentsService } from "@/services/onlinePayments";
import { subscriptionService } from "@/services/subscription/subscriptionService";
import { createPlan, enrollStudent, resetAcademy } from "@/test/academy";

/** Zona de perigo, encerrar a conta de recebimento (doc product/24 §8.1), na demonstração. */
async function academyWithAccount(): Promise<void> {
  resetAcademy();
  await subscriptionService.setTier("pro");
  onlinePaymentsService.syncSubaccountApproved({ gatewayAccountId: "acc-1", gatewayWalletId: "w-1", gatewayStatus: "approved" });
}

async function studentWithCharge(): Promise<{ student: Client; charge: Charge }> {
  const plan = await createPlan("monthly", 15000, "Plano");
  const student = await enrollStudent({ plan, name: "Aluno", startDate: "2026-09-01", strategy: "full_cycle" });
  return { student, charge: store.charges.find((c) => c.studentId === student.id)! };
}

describe("encerrar a conta de recebimento", () => {
  beforeEach(academyWithAccount);

  it("cancela as cobranças online em aberto, desliga a cobrança online e grava o pedido", async () => {
    const { charge } = await studentWithCharge();
    await onlinePaymentsService.createForCharge(charge.id, "pix");
    const before = await onlinePaymentsService.closureCheck();
    expect(before).toMatchObject({ hasAccount: true, openOnlineCount: 1, blockedReason: undefined });

    const res = await onlinePaymentsService.requestClosure();
    expect(res).toMatchObject({ success: true, canceledCount: 1, closure: { status: "requested" } });
    const settings = await onlinePaymentsService.getSettings();
    expect(settings.enabled).toBe(false);
    expect(settings.closure?.status).toBe("requested");
    expect(store.onlinePayments.every((p) => p.status !== "awaiting")).toBe(true);

    const after = await onlinePaymentsService.closureCheck();
    expect(after.blockedReason).toBe("O encerramento já foi pedido.");
  });

  it("desistir tira o pedido; a cobrança online continua desligada", async () => {
    await onlinePaymentsService.updateSettings({ enabled: true });
    await onlinePaymentsService.requestClosure();
    const res = await onlinePaymentsService.cancelClosure();
    expect(res.success).toBe(true);
    const settings = await onlinePaymentsService.getSettings();
    expect(settings.closure).toBeUndefined();
    expect(settings.enabled).toBe(false);
  });

  it("sem conta de recebimento, não pede", async () => {
    resetAcademy();
    const check = await onlinePaymentsService.closureCheck();
    expect(check.blockedReason).toBe("Este espaço não tem conta de recebimento aberta.");
    await expect(onlinePaymentsService.requestClosure()).rejects.toBeTruthy();
  });
});
