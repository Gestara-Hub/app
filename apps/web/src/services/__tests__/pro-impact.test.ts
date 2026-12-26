import { describe, expect, it } from "vitest";
import { proImpactOf, type ProImpactInput } from "@/services/communication/proImpactRules";

const base: ProImpactInput = {
  month: "2026-12",
  automationOn: true,
  logs: [],
  charges: [],
  presences: [],
  packageSales: [],
  dayOf: (iso) => iso.slice(0, 10),
};

describe("proImpactOf (cartão O Pro trabalhou por você)", () => {
  it("conta só as automáticas do mês que não falharam", () => {
    const r = proImpactOf({
      ...base,
      logs: [
        { trigger: "birthday_greeting", status: "delivered", sentAt: "2026-12-03T10:00:00Z", automatic: true },
        { trigger: "billing_due_date", status: "read", sentAt: "2026-12-05T10:00:00Z", automatic: true, chargeId: "c1" },
        { trigger: "birthday_greeting", status: "failed", sentAt: "2026-12-06T10:00:00Z", automatic: true },
        { trigger: "billing_due_date", status: "delivered", sentAt: "2026-12-07T10:00:00Z" },
        { trigger: "birthday_greeting", status: "delivered", sentAt: "2026-11-30T10:00:00Z", automatic: true },
      ],
    });
    expect(r.automaticMessages).toBe(2);
    expect(r.wouldBeAutomatic).toBe(0);
  });

  it("recebido: cobrança paga no mês depois do lembrete automático dela", () => {
    const r = proImpactOf({
      ...base,
      logs: [
        { trigger: "billing_due_date", status: "delivered", sentAt: "2026-12-05T10:00:00Z", automatic: true, chargeId: "c1" },
        { trigger: "billing_after_due", status: "delivered", sentAt: "2026-12-05T10:00:00Z", chargeId: "c2" },
        { trigger: "billing_due_date", status: "delivered", sentAt: "2026-12-09T10:00:00Z", automatic: true, chargeId: "c3" },
      ],
      charges: [
        { id: "c1", studentId: "a", status: "paid", paidAt: "2026-12-06T12:00:00Z", amountCents: 15000 },
        { id: "c2", studentId: "b", status: "paid", paidAt: "2026-12-06T12:00:00Z", amountCents: 9000 },
        { id: "c3", studentId: "c", status: "paid", paidAt: "2026-12-08T12:00:00Z", amountCents: 7000 },
      ],
    });
    expect(r.recoveredAmountCents).toBe(15000);
  });

  it("voltou às aulas em até 14 dias e renovou o pacote, um por aluno", () => {
    const r = proImpactOf({
      ...base,
      logs: [
        { trigger: "absence_alert", status: "delivered", sentAt: "2026-12-02T17:00:00Z", automatic: true, clientId: "a" },
        { trigger: "absence_alert", status: "delivered", sentAt: "2026-12-02T17:00:00Z", automatic: true, clientId: "b" },
        { trigger: "package_ending", status: "delivered", sentAt: "2026-12-04T13:00:00Z", automatic: true, clientId: "c" },
        { trigger: "package_ending", status: "delivered", sentAt: "2026-12-04T13:00:00Z", automatic: true, clientId: "d" },
      ],
      presences: [
        { studentId: "a", date: "2026-12-07" },
        { studentId: "a", date: "2026-12-09" },
        { studentId: "b", date: "2026-12-20" },
      ],
      packageSales: [
        { studentId: "c", createdAt: "2026-12-10T10:00:00Z" },
        { studentId: "d", createdAt: "2026-12-01T10:00:00Z" },
      ],
    });
    expect(r.studentsBack).toBe(1);
    expect(r.packagesRenewed).toBe(1);
  });

  it("sem o automático: os lembretes mandados à mão que no Pro sairiam sozinhos", () => {
    const r = proImpactOf({
      ...base,
      automationOn: false,
      logs: [
        { trigger: "billing_due_date", status: "opened", sentAt: "2026-12-05T10:00:00Z" },
        { trigger: "absence_alert", status: "opened", sentAt: "2026-12-06T10:00:00Z" },
        { trigger: "manual_broadcast", status: "opened", sentAt: "2026-12-06T10:00:00Z" },
        { trigger: "welcome_student", status: "opened", sentAt: "2026-12-06T10:00:00Z" },
        { trigger: "birthday_greeting", status: "opened", sentAt: "2026-11-06T10:00:00Z" },
      ],
    });
    expect(r).toMatchObject({ automationOn: false, automaticMessages: 0, wouldBeAutomatic: 2 });
  });
});
