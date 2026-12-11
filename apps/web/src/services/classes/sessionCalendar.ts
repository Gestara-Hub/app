import type { ClassGroup, ClassMeetingSlot, DateISO, Id, ScheduleException } from "@gestarahub/contracts";
import { cancellationOf, exceptionsWithin } from "@gestarahub/core/schedule-exceptions";
import { meetingSlotsOn, weekdayOf } from "@gestarahub/core/scheduling";
import { apiError } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { datesBetween, makeSessionId } from "./classShared";

/**
 * Leitura unica das aulas (doc product/32): o calendario e o horario semanal da
 * turma mais as excecoes de calendario. Chamada, calendario, lembretes,
 * pagamento de quem da a aula, relatorios e certificado perguntam aqui quais
 * aulas existem e quais ficaram sem acontecer; nenhum deles refaz a conta.
 */

export interface CalendarSession {
  g: ClassGroup;
  id: Id;
  date: DateISO;
  slot: ClassMeetingSlot;
  /** Quem da a aula de fato (o substituto, se houver). */
  instructorId: Id;
  /** Excecao que deixa a aula sem acontecer; ausente = a aula acontece. */
  canceledBy?: ScheduleException;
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

function substitutes(): Map<Id, Id> {
  const map = new Map<Id, Id>();
  for (const o of store.sessionOverrides ?? []) if (o.instructorId) map.set(o.sessionId, o.instructorId);
  return map;
}

/**
 * Aulas das turmas entre duas datas, em ordem de data e horario: a grade que
 * valia em cada data (mudar o horario nao redesenha o passado), dentro do
 * inicio e do fim da turma, com quem da a aula de fato e a excecao que a
 * cancela, se houver. As canceladas vem junto: quem nao as quer filtra
 * `canceledBy`.
 */
export function calendarSessions(
  groups: readonly ClassGroup[],
  dateFrom: DateISO,
  dateTo: DateISO,
  options: CalendarOptions = {},
): CalendarSession[] {
  const exceptions = exceptionsWithin(options.exceptions ?? scheduleExceptions(), dateFrom, dateTo);
  const substituteOf = substitutes();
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
        const instructorId = substituteOf.get(id) ?? g.instructorId;
        out.push({
          g,
          id,
          date,
          slot,
          instructorId,
          canceledBy:
            exceptions.length > 0
              ? cancellationOf({ classGroupId: g.id, date, start: slot.start, instructorId }, exceptions)
              : undefined,
        });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.slot.start.localeCompare(b.slot.start));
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
  const instructorId =
    (store.sessionOverrides ?? []).find((o) => o.sessionId === id)?.instructorId ?? g.instructorId;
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
