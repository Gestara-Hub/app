import type { DateISO, FormerStudentView, Id } from "@gestarahub/contracts";
import { differenceInCalendarDays, parseISO } from "date-fns";

/**
 * Ex-aluno para chamar de volta (doc product/36, 28/12/2026), pura: a ultima
 * matricula foi encerrada entre 30 e 180 dias atras (troca de turma nao
 * conta) e o aluno nao tem outra matricula ativa nem pacote em uso. Antes de
 * 30 dias e cedo; depois de 180, a chance de voltar e pequena.
 */
export const FORMER_MIN_DAYS = 30;
export const FORMER_MAX_DAYS = 180;

export interface FormerStudentInput {
  studentId: Id;
  enrollments: readonly {
    status: string;
    /** Dia em que foi encerrada (no fuso do espaco). */
    endedOn?: DateISO;
    cancellationReason?: string;
    movedToClassGroupId?: Id;
  }[];
  /** Tem pacote ativo com aula sobrando e dentro da validade. */
  packageInUse: boolean;
}

export function formerStudentOf(input: FormerStudentInput, today: DateISO): FormerStudentView | null {
  if (input.packageInUse) return null;
  if (input.enrollments.some((e) => e.status === "active")) return null;
  const left = input.enrollments
    .filter((e) => e.status === "canceled" && e.endedOn && !e.movedToClassGroupId)
    .sort((a, b) => (b.endedOn as string).localeCompare(a.endedOn as string))[0];
  if (!left?.endedOn) return null;
  const days = differenceInCalendarDays(parseISO(today), parseISO(left.endedOn));
  if (days < FORMER_MIN_DAYS || days > FORMER_MAX_DAYS) return null;
  const reason = left.cancellationReason?.trim();
  return { studentId: input.studentId, leftOn: left.endedOn, daysAway: days, ...(reason ? { reason } : {}) };
}
