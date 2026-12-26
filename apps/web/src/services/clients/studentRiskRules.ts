import type { AttendanceStatus, DateISO, Id, StudentRiskSignal, StudentRiskView } from "@gestarahub/contracts";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";

/**
 * Aluno em risco (doc product/35, 26/12/2026), pura: cinco sinais que o
 * sistema ja calcula, sem campo novo no aluno. "Em risco" e quem tem 2 sinais
 * ou mais, ou "sumiu" sozinho (basta). Um sinal isolado nao entra: a cobranca
 * e o "Sentimos sua falta" ja cuidam dele.
 */

/** Sem presenca ha tantos dias, com chamada feita na turma no periodo: "sumiu". */
export const RISK_MISSING_DAYS = 21;
/** Frequencia: ultimos 30 dias contra os 60 anteriores. */
export const RISK_RECENT_DAYS = 30;
export const RISK_BEFORE_DAYS = 60;
/** Queda minima (em pontos) e aulas minimas em cada periodo. */
export const RISK_DROP_POINTS = 0.3;
export const RISK_MIN_LESSONS = 4;
export const RISK_STREAK = 3;
/** Cobranca vencida ha mais de tantos dias. */
export const RISK_OVERDUE_DAYS = 7;

export interface StudentRiskInput {
  studentId: Id;
  /** Matriculas ativas: turma e dia da matricula. */
  enrollments: readonly { classGroupId: Id; enrolledOn: DateISO }[];
  /** Marcacoes do aluno nas turmas: dia da aula e situacao. */
  marks: readonly { classGroupId: Id; date: DateISO; status: AttendanceStatus }[];
  /** Dias com chamada feita em cada turma (de qualquer aluno). */
  rollCallDays: ReadonlyMap<Id, readonly DateISO[]>;
  /** Vencimentos das cobrancas em atraso (vazio sem permissao do financeiro). */
  overdueDueDates: readonly DateISO[];
  /** Pacote acabou (usado ate o fim ou vencido) sem compra nova. */
  packageEnded: boolean;
}

const minus = (today: DateISO, days: number) => format(addDays(parseISO(today), -days), "yyyy-MM-dd");

function rate(marks: StudentRiskInput["marks"], from: DateISO, to: DateISO): { rate: number; lessons: number } {
  let present = 0;
  let absent = 0;
  for (const m of marks) {
    if (m.date < from || m.date > to) continue;
    if (m.status === "present") present += 1;
    else if (m.status === "absent") absent += 1;
  }
  const lessons = present + absent;
  return { rate: lessons > 0 ? present / lessons : 0, lessons };
}

export function studentRiskOf(input: StudentRiskInput, today: DateISO): StudentRiskView | null {
  const signals: StudentRiskSignal[] = [];
  const groups = new Set(input.enrollments.map((e) => e.classGroupId));
  const marks = input.marks.filter((m) => groups.has(m.classGroupId) && m.date <= today);
  let daysAway: number | undefined;

  // Sumiu: matriculado ha mais de 21 dias, com chamada feita na turma no periodo e sem presenca.
  const missingFrom = minus(today, RISK_MISSING_DAYS - 1);
  const oldEnough = input.enrollments.filter((e) => e.enrolledOn <= missingFrom);
  const rollCallInWindow = oldEnough.some((e) =>
    (input.rollCallDays.get(e.classGroupId) ?? []).some((d) => d >= missingFrom && d <= today),
  );
  const presentInWindow = marks.some((m) => m.status === "present" && m.date >= missingFrom);
  if (oldEnough.length > 0 && rollCallInWindow && !presentInWindow) {
    signals.push("missing");
    const lastPresent = marks.filter((m) => m.status === "present").map((m) => m.date).sort().at(-1);
    if (lastPresent) daysAway = differenceInCalendarDays(parseISO(today), parseISO(lastPresent));
  }

  // Frequencia caiu: 30 pontos ou mais, com aulas suficientes nos dois periodos.
  const recentFrom = minus(today, RISK_RECENT_DAYS - 1);
  const beforeTo = minus(today, RISK_RECENT_DAYS);
  const beforeFrom = minus(today, RISK_RECENT_DAYS + RISK_BEFORE_DAYS - 1);
  const recent = rate(marks, recentFrom, today);
  const before = rate(marks, beforeFrom, beforeTo);
  if (recent.lessons >= RISK_MIN_LESSONS && before.lessons >= RISK_MIN_LESSONS && before.rate - recent.rate >= RISK_DROP_POINTS) {
    signals.push("attendance_drop");
  }

  // Faltas seguidas: a mesma conta do "Sentimos sua falta" (justificada interrompe).
  let streak = 0;
  for (const m of [...marks].sort((a, b) => b.date.localeCompare(a.date))) {
    if (m.status !== "absent") break;
    streak += 1;
  }
  if (streak >= RISK_STREAK) signals.push("absence_streak");

  const overdueBefore = minus(today, RISK_OVERDUE_DAYS);
  if (input.overdueDueDates.some((d) => d < overdueBefore)) signals.push("overdue");
  if (input.packageEnded) signals.push("package_ended");

  const atRisk = signals.length >= 2 || signals.includes("missing");
  return atRisk ? { studentId: input.studentId, signals, ...(daysAway !== undefined ? { daysAway } : {}) } : null;
}

