import type { Charge, MessageLog, MessageTrigger, ProImpactSummary } from "@gestarahub/contracts";
import { addDays, format, parseISO } from "date-fns";

/**
 * Conta do cartao "O Pro trabalhou por voce" (doc product/25, 26/12/2026),
 * pura: so numeros reais do mes, a partir das mensagens marcadas como
 * automaticas. Nada de estimativa (tempo poupado e afins).
 */

/** Depois do aviso, quantos dias valem para "voltou" e "renovou". */
export const IMPACT_FOLLOW_DAYS = 14;

/** Gatilhos que saem sozinhos no Pro (o que o Gratis manda a mao conta em "sairiam sozinhos"). */
export const AUTOMATIC_TRIGGERS: readonly MessageTrigger[] = [
  "billing_before_due",
  "billing_due_date",
  "billing_after_due",
  "billing_critical",
  "charge_reminder",
  "birthday_greeting",
  "absence_alert",
  "package_ending",
  "event_reminder",
];

const BILLING_TRIGGERS: readonly MessageTrigger[] = [
  "billing_before_due",
  "billing_due_date",
  "billing_after_due",
  "billing_critical",
  "charge_reminder",
];

export interface ProImpactInput {
  /** Mes no fuso do espaco ("2026-12"). */
  month: string;
  automationOn: boolean;
  logs: readonly Pick<MessageLog, "trigger" | "status" | "clientId" | "chargeId" | "sentAt" | "automatic">[];
  charges: readonly Pick<Charge, "id" | "studentId" | "status" | "paidAt" | "amountCents">[];
  /** Presencas: aluno e dia da aula. */
  presences: readonly { studentId: string; date: string }[];
  /** Pacotes vendidos: aluno e quando. */
  packageSales: readonly { studentId: string; createdAt: string }[];
  /** Dia no fuso do espaco de um instante. */
  dayOf: (iso: string) => string;
}

const plusDays = (day: string, days: number) => format(addDays(parseISO(day), days), "yyyy-MM-dd");

export function proImpactOf(input: ProImpactInput): ProImpactSummary {
  const { month, dayOf } = input;
  const inMonth = (iso: string) => dayOf(iso).slice(0, 7) === month;
  const counted = input.logs.filter((l) => l.status !== "failed");
  const auto = counted.filter((l) => l.automatic);
  const autoInMonth = auto.filter((l) => inMonth(l.sentAt));

  const billingAuto = auto.filter((l) => BILLING_TRIGGERS.includes(l.trigger) && l.chargeId);
  const recoveredAmountCents = input.charges
    .filter((c) => c.status === "paid" && c.paidAt && inMonth(c.paidAt))
    .filter((c) => billingAuto.some((l) => l.chargeId === c.id && l.sentAt <= (c.paidAt ?? "")))
    .reduce((sum, c) => sum + c.amountCents, 0);

  const followed = (trigger: MessageTrigger, happened: (studentId: string, from: string, until: string, sentAt: string) => boolean) => {
    const students = new Set<string>();
    for (const log of autoInMonth) {
      if (log.trigger !== trigger || !log.clientId || students.has(log.clientId)) continue;
      const day = dayOf(log.sentAt);
      if (happened(log.clientId, day, plusDays(day, IMPACT_FOLLOW_DAYS), log.sentAt)) students.add(log.clientId);
    }
    return students.size;
  };
  const studentsBack = followed("absence_alert", (studentId, from, until) =>
    input.presences.some((p) => p.studentId === studentId && p.date > from && p.date <= until),
  );
  const packagesRenewed = followed("package_ending", (studentId, _from, until, sentAt) =>
    input.packageSales.some((s) => s.studentId === studentId && s.createdAt > sentAt && dayOf(s.createdAt) <= until),
  );

  const wouldBeAutomatic = input.automationOn
    ? 0
    : counted.filter((l) => !l.automatic && AUTOMATIC_TRIGGERS.includes(l.trigger) && inMonth(l.sentAt)).length;

  return {
    month,
    automationOn: input.automationOn,
    automaticMessages: autoInMonth.length,
    recoveredAmountCents,
    studentsBack,
    packagesRenewed,
    wouldBeAutomatic,
  };
}
