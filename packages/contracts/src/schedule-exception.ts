import type { DateISO, DateTimeISO, Id, TenantScopeFields, TimeISO } from "./common";

/**
 * Excecao de calendario (doc product/32): o calendario da turma e o horario
 * semanal (`ClassGroup.meetingSlots`) mais estas excecoes. Cancelar uma aula,
 * parar uma turma por duas semanas, feriado, recesso e professor ausente sao a
 * mesma linha, mudando para quem e quando.
 */

/**
 * O que acontece com as aulas que a excecao alcanca:
 * - `no_class`: nao ha aula;
 * - `keep_class`: ha aula mesmo com uma excecao mais ampla dizendo que nao
 *   (a turma que abre no feriado, "Reativar aula");
 * - `changed`: "Aula alterada" (etapa 2, 19/12/2026), so no escopo `session`:
 *   outro horario e/ou outra pessoa dando a aula naquela data. Nao decide se a
 *   aula acontece (isso e das outras tres): uma aula pode ter uma linha de
 *   situacao e uma de alteracao. A aula segue com o id do horario original.
 *
 * "Aula extra" (etapa 3) entra como novo valor, sem mudar a tabela.
 */
export type ScheduleExceptionKind = "no_class" | "keep_class" | "changed";

/** Para quem vale, da mais ampla a mais especifica. A mais especifica vence. */
export type ScheduleExceptionScope = "space" | "instructor" | "class" | "session";

export interface ScheduleException {
  id: Id;
  organizationId: Id;
  unitId: Id;
  kind: ScheduleExceptionKind;
  scope: ScheduleExceptionScope;
  /** Escopos `class` e `session`. */
  classGroupId?: Id;
  /**
   * Escopo `instructor`: de quem sao as aulas (quem da de fato, o substituto
   * se houver). Aula alterada: quem da a aula naquela data (ausente = o titular).
   */
  instructorId?: Id;
  /** Escopo `session`: horario de inicio da aula, na data `startDate` (o original, mesmo alterada). */
  sessionStart?: TimeISO;
  /** Aula alterada: novo inicio e fim naquela data (ausentes = o horario da grade). */
  changedStart?: TimeISO;
  changedEnd?: TimeISO;
  startDate: DateISO;
  /** Igual a `startDate` quando e um dia so. */
  endDate: DateISO;
  reason?: string;
  createdAt: DateTimeISO;
  updatedAt: DateTimeISO;
}

/** Dias sem aula pedidos pela tela (sempre `no_class`). */
export type CreateScheduleException = Omit<
  ScheduleException,
  "id" | "kind" | "createdAt" | "updatedAt" | TenantScopeFields
>;

export interface ScheduleExceptionView extends ScheduleException {
  /** "Espaço todo", o nome da turma ou de quem da a aula. */
  targetLabel: string;
  /** Aulas que ela deixa sem acontecer hoje (as que outra excecao mantem nao contam). */
  sessionsCount: number;
}

/** Aula avulsa ja paga de uma aula que fica sem acontecer: manter ou estornar. */
export interface ScheduleExceptionPaidDropin {
  chargeId: Id;
  studentId: Id;
  studentName: string;
  className: string;
  date: DateISO;
  amountCents: number;
  paidOnline?: boolean;
}

/** O que muda ao gravar a excecao (a tela mostra antes de confirmar). */
export interface ScheduleExceptionPreview {
  /** Aulas que deixam de acontecer por causa desta excecao (as ja canceladas nao contam). */
  sessionsCount: number;
  firstDate?: DateISO;
  lastDate?: DateISO;
  classes: { classGroupId: Id; className: string; sessionsCount: number }[];
  /** Alunos matriculados nas turmas afetadas (quem avisar). */
  studentsCount: number;
  /** Reservas (avulsa, experimental e pacote) que saem da aula. */
  reservationsCount: number;
  /** Avulsas em aberto canceladas pelo sistema. */
  openDropinCharges: number;
  /** Avulsas ja pagas: nao mudam sozinhas. */
  paidDropins: ScheduleExceptionPaidDropin[];
  /** Aulas com chamada feita: as marcacoes sao apagadas. */
  markedSessions: number;
  /** Aulas de pacote devolvidas ao apagar a chamada. */
  packageLessonsReturned: number;
  /** Aulas de mes ja fechado no pagamento de quem da a aula (o fechamento nao muda). */
  closedPayoutSessions: number;
}

export interface ScheduleExceptionResult extends ScheduleExceptionPreview {
  exception: ScheduleExceptionView;
}

/** Aula cancelada: de onde veio e o texto para a tela. */
export interface SessionCancellation {
  exceptionId: Id;
  scope: ScheduleExceptionScope;
  reason?: string;
}

/** "Alterar aula" (etapa 2): so naquela data. Sem horario e sem pessoa nova, desfaz. */
export interface ChangeSessionPayload {
  /** Novo inicio e fim; iguais aos da grade = sem mudar o horario. */
  start: TimeISO;
  end: TimeISO;
  /** Quem da a aula; o titular da turma = sem trocar. */
  instructorId: Id;
  reason?: string;
}

/** O que mudou na aula (para o selo "Alterada" e o "antes 19:00"). */
export interface SessionChange {
  exceptionId: Id;
  /** Horario da grade, quando o horario mudou. */
  originalStart?: TimeISO;
  originalEnd?: TimeISO;
  reason?: string;
}
