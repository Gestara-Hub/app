import type { ClassGroup, ClassMeetingSlot, DateISO, Id, ScheduleException, TimeISO } from "@gestarahub/contracts";
import { cancellationOf, exceptionsWithin, sessionChangeOf } from "@gestarahub/core/schedule-exceptions";
import { meetingSlotsOn, weekdayOf } from "@gestarahub/core/scheduling";
import { apiError } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { datesBetween, makeSessionId, parseSessionId } from "./classShared";

/**
 * Leitura unica das aulas (doc product/32): o calendario e o horario semanal da
 * turma mais as excecoes de calendario. Chamada, calendario, lembretes,
 * pagamento de quem da a aula, relatorios e certificado perguntam aqui quais
 * aulas existem, quando e com quem acontecem e quais ficaram sem acontecer;
 * nenhum deles refaz a conta.
 *
 * Aula alterada (etapa 2, 19/12/2026): a aula guarda o id do horario da grade
 * (`slot`, o que liga chamada, reservas e avulsas) e acontece em `start`/`end`
 * com `instructorId`. O substituto de antes (`class_session_overrides`) virou
 * alteracao so da pessoa (migracao 132); a tabela antiga nao e mais lida.
 */

export interface CalendarSession {
  g: ClassGroup;
  id: Id;
  date: DateISO;
  /** Encontro da grade (o id da aula sai do inicio dele, mesmo alterada). */
  slot: ClassMeetingSlot;
  /** Quando a aula acontece de fato (o horario alterado, se houver). */
  start: TimeISO;
  end: TimeISO;
  /** Quem da a aula de fato (o substituto, se houver). */
  instructorId: Id;
  /** Excecao que deixa a aula sem acontecer; ausente = a aula acontece. */
  canceledBy?: ScheduleException;
  /** "Aula alterada" naquela data. */
  change?: ScheduleException;
}

export interface CalendarOptions {
  /** Ultimo dia com aulas de cada turma alem do fim dela (ex.: o dia em que foi inativada). */
  lastDate?: (g: ClassGroup) => DateISO | undefined;
  /** Excecoes a considerar (padrao: as do espaco). Serve para simular uma excecao antes de gravar. */
  exceptions?: readonly ScheduleException[];
}

/** Excecoes de calendario do espaco (lista vazia enquanto nenhuma foi criada). */
export function scheduleExceptions(): readonly ScheduleException[] {
  return store.scheduleExceptions ?? [];
}

/** Alteracao da aula pelo id (turma, data e inicio da grade). */
export function sessionChange(
  sessionId: Id,
  exceptions: readonly ScheduleException[] = scheduleExceptions(),
): ScheduleException | undefined {
  const p = parseSessionId(sessionId);
  return p ? sessionChangeOf({ classGroupId: p.classGroupId, date: p.date, start: p.start }, exceptions) : undefined;
}

/** Quem da a aula de fato: a pessoa da alteracao ou o titular. */
export function effectiveInstructorId(
  g: Pick<ClassGroup, "instructorId">,
  sessionId: Id,
  exceptions: readonly ScheduleException[] = scheduleExceptions(),
): Id {
  return sessionChange(sessionId, exceptions)?.instructorId ?? g.instructorId;
}

/** Alteracoes de pessoa do espaco (aula -> quem da), para varrer muitas aulas de uma vez. */
export function substituteBySession(): Map<Id, Id> {
  const map = new Map<Id, Id>();
  for (const e of scheduleExceptions()) {
    if (e.kind !== "changed" || !e.instructorId || !e.classGroupId || !e.sessionStart) continue;
    map.set(makeSessionId(e.classGroupId, e.startDate, e.sessionStart), e.instructorId);
  }
  return map;
}

/** Turmas e aulas em que a pessoa da aula no lugar do titular. */
export function sessionsSubstitutedBy(instructorId: Id): { classGroupId: Id; sessionId: Id }[] {
  const out: { classGroupId: Id; sessionId: Id }[] = [];
  for (const e of scheduleExceptions()) {
    if (e.kind !== "changed" || e.instructorId !== instructorId || !e.classGroupId || !e.sessionStart) continue;
    out.push({ classGroupId: e.classGroupId, sessionId: makeSessionId(e.classGroupId, e.startDate, e.sessionStart) });
  }
  return out;
}

/**
 * Aulas das turmas entre duas datas, em ordem de data e horario: a grade que
 * valia em cada data (mudar o horario nao redesenha o passado), dentro do
 * inicio e do fim da turma, com o horario e quem da a aula de fato e a excecao
 * que a cancela, se houver. As canceladas vem junto: quem nao as quer filtra
 * `canceledBy`.
 */
export function calendarSessions(
  groups: readonly ClassGroup[],
  dateFrom: DateISO,
  dateTo: DateISO,
  options: CalendarOptions = {},
): CalendarSession[] {
  const exceptions = exceptionsWithin(options.exceptions ?? scheduleExceptions(), dateFrom, dateTo);
  const out: CalendarSession[] = [];
  for (const date of datesBetween(dateFrom, dateTo)) {
    const wd = weekdayOf(date);
    for (const g of groups) {
      if (date < g.startDate || (g.endDate && date > g.endDate)) continue;
      const last = options.lastDate?.(g);
      if (last && date > last) continue;
      for (const slot of meetingSlotsOn(g, date)) {
        if (slot.weekday !== wd) continue;
        const id = makeSessionId(g.id, date, slot.start);
        const change =
          exceptions.length > 0 ? sessionChangeOf({ classGroupId: g.id, date, start: slot.start }, exceptions) : undefined;
        const instructorId = change?.instructorId ?? g.instructorId;
        out.push({
          g,
          id,
          date,
          slot,
          start: change?.changedStart ?? slot.start,
          end: change?.changedEnd ?? slot.end,
          instructorId,
          canceledBy:
            exceptions.length > 0
              ? cancellationOf({ classGroupId: g.id, date, start: slot.start, instructorId }, exceptions)
              : undefined,
          ...(change ? { change } : {}),
        });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

/** Aulas que acontecem (sem as canceladas). */
export function heldSessions(
  groups: readonly ClassGroup[],
  dateFrom: DateISO,
  dateTo: DateISO,
  options: CalendarOptions = {},
): CalendarSession[] {
  return calendarSessions(groups, dateFrom, dateTo, options).filter((s) => !s.canceledBy);
}

/** Excecao que cancela uma aula (a aula ja resolvida: turma, data e encontro da grade). */
export function sessionCancellation(
  g: Pick<ClassGroup, "id" | "instructorId">,
  date: DateISO,
  slot: Pick<ClassMeetingSlot, "start">,
  exceptions: readonly ScheduleException[] = scheduleExceptions(),
): ScheduleException | undefined {
  if (exceptions.length === 0) return undefined;
  const id = makeSessionId(g.id, date, slot.start);
  const instructorId = effectiveInstructorId(g, id, exceptions);
  return cancellationOf({ classGroupId: g.id, date, start: slot.start, instructorId }, exceptions);
}

/** Chamada e reserva so em aula que acontece. */
export function assertSessionHeld(
  g: Pick<ClassGroup, "id" | "instructorId">,
  date: DateISO,
  slot: Pick<ClassMeetingSlot, "start">,
): void {
  if (sessionCancellation(g, date, slot)) {
    throw apiError("VALIDATION", "Esta aula foi cancelada. Para usar, reative a aula.", { httpStatus: 422 });
  }
}
