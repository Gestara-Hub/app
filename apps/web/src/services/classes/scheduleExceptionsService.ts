import type {
  Charge,
  ClassReservation,
  ClassSessionDetail,
  CreateScheduleException,
  DateISO,
  Id,
  ScheduleException,
  ScheduleExceptionPaidDropin,
  ScheduleExceptionPreview,
  ScheduleExceptionResult,
  ScheduleExceptionView,
} from "@gestarahub/contracts";
import { isIsoDate, isPastSlot } from "@gestarahub/core/date";
import { plural } from "@gestarahub/core/format";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { teamWords } from "@/services/world/nouns";
import { apiError, newId, notFoundError, nowIso, readOp, validationError, writeOp } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { auditLogService } from "../audit/auditLogService";
import { hasPackageUsage } from "../billing";
import { cancelOnlinePaymentsForCharge } from "../onlinePayments";
import { syncAttendanceUsage } from "./attendancePackageUsage";
import { brDate, clone, enrollmentsOn, instructorName, makeSessionId, resolveSession, studentName, todayISO } from "./classShared";
import { validateSubstituteConflict } from "./classValidation";
import { buildSessionDetail } from "./classViews";
import {
  calendarSessions,
  effectiveInstructorId,
  scheduleExceptions,
  sessionCancellation,
  sessionChange,
  type CalendarSession,
} from "./sessionCalendar";
import { actorTeacherId, teacherSeesClass } from "./teacherScope";

/**
 * Dias sem aula (doc product/32, etapa 1): cancelar uma aula, parar uma turma
 * por um periodo, ausencia de quem da a aula, feriado e recesso gravam a mesma
 * excecao de calendario. Qualquer que seja a origem, a consequencia e uma so
 * (`applyCancellation`): a chamada feita e apagada e devolve as aulas do
 * pacote; as reservas saem; a avulsa em aberto e cancelada pelo sistema; a ja
 * paga nao muda sozinha (a tela pergunta manter ou estornar). Mensalidade e
 * curso nao mudam.
 */

const MAX_DAYS = 366;
const MAX_REASON = 120;
const CHARGE_NOTE = "Aula cancelada";
const OPEN = new Set(["pending", "overdue"]);

function sameSession(e: ScheduleException, c: Pick<ScheduleException, "classGroupId" | "startDate" | "sessionStart">): boolean {
  // A linha de situacao da aula (cancelada ou mantida); a alteracao e outra linha.
  return (
    e.scope === "session" &&
    e.kind !== "changed" &&
    e.classGroupId === c.classGroupId &&
    e.startDate === c.startDate &&
    e.sessionStart === c.sessionStart
  );
}

/** Aulas do periodo: turmas ativas e, nas inativas, as que ja passaram (mesma regra de `resolveSession`). */
function sessionsBetween(dateFrom: DateISO, dateTo: DateISO, exceptions: readonly ScheduleException[]): CalendarSession[] {
  const today = todayISO();
  return calendarSessions(store.classGroups, dateFrom, dateTo, {
    exceptions,
    lastDate: (g) => (g.status === "active" ? undefined : today),
  });
}

function when(e: Pick<ScheduleException, "startDate" | "endDate">): string {
  return e.startDate === e.endDate ? `em ${brDate(e.startDate)}` : `de ${brDate(e.startDate)} a ${brDate(e.endDate)}`;
}

/**
 * "Reativar aula" que nao segura mais nada (o feriado ou o recesso saiu): sai
 * junto, para nao manter a aula aberta num feriado posto depois na mesma data.
 */
function withoutOrphanKeeps(list: readonly ScheduleException[], from: DateISO, to: DateISO): ScheduleException[] {
  return list.filter((keep) => {
    if (keep.kind !== "keep_class" || keep.startDate < from || keep.startDate > to) return true;
    return list.some(
      (e) =>
        e.kind === "no_class" &&
        e.startDate <= keep.startDate &&
        e.endDate >= keep.startDate &&
        (e.scope === "space" || e.scope === "instructor" || (e.scope === "class" && e.classGroupId === keep.classGroupId)),
    );
  });
}

function targetLabel(e: ScheduleException): string {
  if (e.scope === "space") return "Espaço todo";
  if (e.scope === "instructor") return instructorName(e.instructorId ?? "") || teamWords().title;
  const className = store.classGroups.find((g) => g.id === e.classGroupId)?.name ?? "Turma";
  return e.scope === "session" ? `${className} · ${e.sessionStart}` : className;
}

function toView(e: ScheduleException): ScheduleExceptionView {
  const all = scheduleExceptions();
  return {
    ...e,
    targetLabel: targetLabel(e),
    sessionsCount: sessionsBetween(e.startDate, e.endDate, all).filter((s) => s.canceledBy?.id === e.id).length,
  };
}

/** Cobranca avulsa da reserva (pelo vinculo ou, em reserva antiga, pela aula e o aluno). */
function dropinChargeOf(r: ClassReservation): Charge | undefined {
  if (r.kind === "package" || r.kind === "trial") return undefined;
  const chargeId = r.chargeId || r.cobrancaId;
  if (chargeId) return store.charges.find((c) => c.id === chargeId);
  return store.charges.find(
    (c) => c.kind === "dropin" && c.sessionId === r.sessionId && c.studentId === r.studentId && c.status !== "canceled",
  );
}

/** O que muda nas aulas que ficam sem acontecer (so leitura: a previa e o resultado saem daqui). */
function summarize(sessions: CalendarSession[]): ScheduleExceptionPreview {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const classes = new Map<Id, { classGroupId: Id; className: string; sessionsCount: number }>();
  const students = new Set<Id>();
  for (const s of sessions) {
    const row = classes.get(s.g.id) ?? { classGroupId: s.g.id, className: s.g.name, sessionsCount: 0 };
    row.sessionsCount += 1;
    classes.set(s.g.id, row);
    for (const e of enrollmentsOn(s.g.id, s.date)) students.add(e.studentId);
  }

  let reservationsCount = 0;
  let openDropinCharges = 0;
  const paidDropins: ScheduleExceptionPaidDropin[] = [];
  for (const r of store.reservations) {
    const s = byId.get(r.sessionId);
    if (!s || r.status !== "reserved") continue;
    reservationsCount += 1;
    students.add(r.studentId);
    const charge = dropinChargeOf(r);
    if (!charge) continue;
    if (OPEN.has(charge.status)) openDropinCharges += 1;
    else if (charge.status === "paid") {
      paidDropins.push({
        chargeId: charge.id,
        studentId: r.studentId,
        studentName: studentName(r.studentId),
        className: s.g.name,
        date: s.date,
        amountCents: charge.amountCents,
        paidOnline: charge.paidVia === "online" ? true : undefined,
      });
    }
  }

  const marked = new Set<Id>();
  let packageLessonsReturned = 0;
  for (const a of store.attendances) {
    if (!byId.has(a.sessionId)) continue;
    marked.add(a.sessionId);
    if (hasPackageUsage(a.studentId, a.sessionId)) packageLessonsReturned += 1;
  }

  const closed = new Set(
    (store.teacherPayouts ?? [])
      .filter((p) => p.status === "closed" || p.status === "paid")
      .map((p) => `${p.professionalId}|${p.competence}`),
  );
  const closedPayoutSessions = sessions.filter(
    (s) => isPastSlot(s.date, s.end) && closed.has(`${s.instructorId}|${s.date.slice(0, 7)}`),
  ).length;

  return {
    sessionsCount: sessions.length,
    firstDate: sessions[0]?.date,
    lastDate: sessions[sessions.length - 1]?.date,
    classes: [...classes.values()].sort((a, b) => a.className.localeCompare(b.className, "pt-BR")),
    studentsCount: students.size,
    reservationsCount,
    openDropinCharges,
    paidDropins: paidDropins.sort((a, b) => a.date.localeCompare(b.date) || a.studentName.localeCompare(b.studentName, "pt-BR")),
    markedSessions: marked.size,
    packageLessonsReturned,
    closedPayoutSessions,
  };
}

/**
 * A consequencia unica de uma aula ficar sem acontecer. Ordem: primeiro o
 * pacote (a devolucao olha a chamada e a reserva), depois a chamada, por fim
 * as reservas com a avulsa em aberto.
 */
function applyCancellation(sessions: CalendarSession[]): void {
  if (sessions.length === 0) return;
  const ids = new Set(sessions.map((s) => s.id));
  for (const a of store.attendances) {
    if (ids.has(a.sessionId)) syncAttendanceUsage(a.sessionId, a.studentId);
  }
  store.attendances = store.attendances.filter((a) => !ids.has(a.sessionId));
  const ts = nowIso();
  for (const r of store.reservations) {
    if (!ids.has(r.sessionId) || r.status !== "reserved") continue;
    const charge = dropinChargeOf(r);
    r.status = "canceled";
    if (charge && OPEN.has(charge.status)) {
      charge.status = "canceled";
      // Cancelada pelo sistema (a aula nao aconteceu), nao por decisao sobre o aluno.
      charge.canceledBy = "system";
      charge.notes = CHARGE_NOTE;
      charge.updatedAt = ts;
      cancelOnlinePaymentsForCharge(charge.id, CHARGE_NOTE);
    }
  }
}

function canceledIds(sessions: CalendarSession[]): Set<Id> {
  return new Set(sessions.filter((s) => s.canceledBy).map((s) => s.id));
}

function assertPeriod(startDate: DateISO, endDate: DateISO): void {
  if (!isIsoDate(startDate)) throw validationError([{ field: "startDate", message: "Informe a data." }]);
  if (!isIsoDate(endDate)) throw validationError([{ field: "endDate", message: "Informe a data final." }]);
  if (endDate < startDate) {
    throw validationError([{ field: "endDate", message: "A data final vem depois da inicial." }]);
  }
  if (differenceInCalendarDays(parseISO(endDate), parseISO(startDate)) + 1 > MAX_DAYS) {
    throw validationError([{ field: "endDate", message: "O período pode ter até 1 ano." }]);
  }
}

/** Confere o pedido e monta a excecao (sem gravar). */
function buildCandidate(input: CreateScheduleException): ScheduleException {
  const reason = input.reason?.trim() || undefined;
  if (reason && reason.length > MAX_REASON) {
    throw validationError([{ field: "reason", message: `O motivo pode ter até ${MAX_REASON} caracteres.` }]);
  }
  const endDate = input.scope === "session" ? input.startDate : input.endDate;
  assertPeriod(input.startDate, endDate);
  const ts = nowIso();
  const base = {
    id: newId(),
    organizationId: store.organization.id,
    unitId: store.unit.id,
    kind: "no_class" as const,
    startDate: input.startDate,
    endDate,
    reason,
    createdAt: ts,
    updatedAt: ts,
  };
  switch (input.scope) {
    case "space":
      return { ...base, scope: "space" };
    case "instructor": {
      const instructor = store.professionals.find((p) => p.id === input.instructorId);
      if (!instructor) throw validationError([{ field: "instructorId", message: `Selecione o ${teamWords().lower}.` }]);
      return { ...base, scope: "instructor", instructorId: instructor.id };
    }
    case "class": {
      const g = store.classGroups.find((x) => x.id === input.classGroupId);
      if (!g) throw validationError([{ field: "classGroupId", message: "Selecione a turma." }]);
      return { ...base, scope: "class", classGroupId: g.id, unitId: g.unitId };
    }
    case "session": {
      if (!input.classGroupId || !input.sessionStart) throw notFoundError("Aula não encontrada.");
      // A aula precisa existir na grade daquela data.
      const { g } = resolveSession(makeSessionId(input.classGroupId, input.startDate, input.sessionStart));
      return { ...base, scope: "session", classGroupId: g.id, sessionStart: input.sessionStart, unitId: g.unitId };
    }
    default:
      throw validationError([{ field: "scope", message: "Escolha para quem vale." }]);
  }
}

interface CancellationPlan {
  candidate: ScheduleException;
  /** Aulas que deixam de acontecer por causa desta excecao. */
  affected: CalendarSession[];
  /** Excecoes como ficam depois de gravar. */
  next: ScheduleException[];
}

/** O que gravar a excecao muda, sem gravar (a previa e a gravacao passam por aqui). */
function planCancellation(input: CreateScheduleException): CancellationPlan {
  const candidate = buildCandidate(input);
  const current = scheduleExceptions();
  // Aula: a linha da propria aula (mantida num feriado, por exemplo) e trocada pela nova.
  const own = candidate.scope === "session" ? current.filter((e) => sameSession(e, candidate)) : [];
  const kept = current.filter((e) => !own.includes(e));
  const next = [...kept, candidate];

  const before = canceledIds(sessionsBetween(candidate.startDate, candidate.endDate, current));
  const covered = sessionsBetween(candidate.startDate, candidate.endDate, [candidate]).filter((s) => s.canceledBy);
  const affected = sessionsBetween(candidate.startDate, candidate.endDate, next).filter(
    (s) => s.canceledBy && !before.has(s.id),
  );

  if (candidate.scope === "session" && affected.length === 0) {
    throw apiError("VALIDATION", "Esta aula já está cancelada.", { httpStatus: 422 });
  }
  if (covered.length === 0 && candidate.scope !== "space") {
    throw validationError([
      {
        field: "startDate",
        message:
          candidate.scope === "class"
            ? "A turma não tem aula neste período."
            : `Este ${teamWords().lower} não dá aula neste período.`,
      },
    ]);
  }
  if (covered.length > 0 && affected.length === 0) {
    throw validationError([{ field: "startDate", message: "As aulas deste período já estão sem acontecer." }]);
  }
  const alreadyClosed =
    candidate.scope === "space" &&
    current.some(
      (e) =>
        e.scope === "space" && e.kind === "no_class" && e.startDate <= candidate.startDate && e.endDate >= candidate.endDate,
    );
  if (alreadyClosed) {
    throw validationError([{ field: "startDate", message: "O espaço já está fechado nessas datas." }]);
  }
  return { candidate, affected, next };
}

function consequences(summary: ScheduleExceptionPreview): string[] {
  return [
    summary.reservationsCount > 0 ? `tirou ${plural(summary.reservationsCount, "reserva", "reservas")}` : "",
    summary.openDropinCharges > 0
      ? `cancelou ${plural(summary.openDropinCharges, "aula avulsa em aberto", "aulas avulsas em aberto")}`
      : "",
    summary.markedSessions > 0 ? `apagou a chamada de ${plural(summary.markedSessions, "aula", "aulas")}` : "",
    summary.packageLessonsReturned > 0
      ? `devolveu ${plural(summary.packageLessonsReturned, "aula de pacote", "aulas de pacote")}`
      : "",
  ].filter(Boolean);
}

function predicateOf(e: ScheduleException, summary: ScheduleExceptionPreview): string {
  const className = store.classGroups.find((g) => g.id === e.classGroupId)?.name ?? "";
  const head =
    e.scope === "session"
      ? `cancelou a aula de ${brDate(e.startDate)} às ${e.sessionStart} da turma ${className}`
      : e.scope === "class"
        ? `deixou a turma ${className} sem aula ${when(e)}`
        : e.scope === "instructor"
          ? `deixou as aulas de ${instructorName(e.instructorId ?? "")} sem acontecer ${when(e)}`
          : `fechou o espaço ${when(e)}`;
  const details = [
    e.reason ? `motivo: ${e.reason}` : "",
    e.scope !== "session" ? plural(summary.sessionsCount, "aula", "aulas") : "",
    ...consequences(summary),
  ].filter(Boolean);
  return details.length > 0 ? `${head} (${details.join("; ")})` : head;
}

export const scheduleExceptionsService = {
  /**
   * Dias sem aula de `from` (padrao: hoje) em diante, em ordem de data. So as
   * que tiram aula: a aula mantida ("Reativar aula") aparece como aula normal.
   * O professor ve as do espaco, as dele e as das turmas dele.
   */
  listScheduleExceptions(filter: { from?: DateISO; classGroupId?: Id } = {}): Promise<ScheduleExceptionView[]> {
    return readOp(async () => {
      const from = filter.from ?? todayISO();
      const teacherId = actorTeacherId();
      const rows = scheduleExceptions().filter((e) => {
        if (e.kind !== "no_class" || e.endDate < from) return false;
        if (filter.classGroupId && e.classGroupId !== filter.classGroupId) return false;
        if (teacherId === undefined || e.scope === "space") return true;
        if (e.scope === "instructor") return e.instructorId === teacherId;
        const g = store.classGroups.find((x) => x.id === e.classGroupId);
        return Boolean(g && teacherSeesClass(g, teacherId));
      });
      return clone(
        rows
          .map(toView)
          .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.targetLabel.localeCompare(b.targetLabel, "pt-BR")),
      );
    });
  },

  /** O que muda ao gravar, para a tela mostrar antes de confirmar. Nao grava nada. */
  previewScheduleException(input: CreateScheduleException): Promise<ScheduleExceptionPreview> {
    return readOp(async () => clone(summarize(planCancellation(input).affected)));
  },

  createScheduleException(input: CreateScheduleException): Promise<ScheduleExceptionResult> {
    return writeOp(async () => {
      const { candidate, affected, next } = planCancellation(input);
      // O resumo e lido antes de aplicar: depois, as reservas e a chamada ja sairam.
      const summary = summarize(affected);
      applyCancellation(affected);
      store.scheduleExceptions = next;
      const exception = toView(candidate);
      auditLogService.record({
        action: "cancelled",
        target: { type: "schedule_exception", id: candidate.id, label: `${exception.targetLabel} ${when(candidate)}` },
        predicate: predicateOf(candidate, summary),
      });
      return clone({ ...summary, exception });
    });
  },

  /**
   * Tira a excecao: as aulas voltam a acontecer (as reservas e a chamada
   * apagadas nao voltam). Tirar uma aula mantida devolve a aula a excecao mais
   * ampla, com a mesma consequencia de cancelar.
   */
  removeScheduleException(id: Id): Promise<void> {
    return writeOp(async () => {
      const current = scheduleExceptions();
      const e = current.find((x) => x.id === id);
      if (!e) throw notFoundError("Dia sem aula não encontrado.");
      const next = withoutOrphanKeeps(
        current.filter((x) => x.id !== id),
        e.startDate,
        e.endDate,
      );
      const before = canceledIds(sessionsBetween(e.startDate, e.endDate, current));
      const newly = sessionsBetween(e.startDate, e.endDate, next).filter((s) => s.canceledBy && !before.has(s.id));
      const restored = sessionsBetween(e.startDate, e.endDate, current).filter((s) => s.canceledBy?.id === e.id).length;
      applyCancellation(newly);
      store.scheduleExceptions = next;
      auditLogService.record({
        action: "deleted",
        target: { type: "schedule_exception", id: e.id, label: `${targetLabel(e)} ${when(e)}` },
        predicate:
          e.kind === "no_class"
            ? `removeu o dia sem aula (${targetLabel(e)}, ${when(e)})${restored > 0 ? `: ${plural(restored, "aula volta", "aulas voltam")} a acontecer` : ""}`
            : `voltou a cancelar a aula de ${brDate(e.startDate)} (${targetLabel(e)})`,
      });
    });
  },

  /**
   * "Reativar aula": a aula volta a acontecer. Cancelada por ela mesma, a
   * excecao sai; cancelada por uma mais ampla (feriado, recesso, turma parada,
   * ausencia), ganha uma excecao propria que a mantem.
   */
  restoreSession(sessionId: Id): Promise<ClassSessionDetail> {
    return writeOp(async () => {
      const { g, date, slot } = resolveSession(sessionId);
      const current = scheduleExceptions();
      const canceledBy = sessionCancellation(g, date, slot, current);
      if (!canceledBy) throw apiError("VALIDATION", "Esta aula não está cancelada.", { httpStatus: 422 });
      const ref = { classGroupId: g.id, startDate: date, sessionStart: slot.start };
      let next = current.filter((e) => !sameSession(e, ref));
      if (sessionCancellation(g, date, slot, next)) {
        const ts = nowIso();
        next = [
          ...next,
          {
            id: newId(),
            organizationId: store.organization.id,
            unitId: g.unitId,
            kind: "keep_class",
            scope: "session",
            classGroupId: g.id,
            sessionStart: slot.start,
            startDate: date,
            endDate: date,
            createdAt: ts,
            updatedAt: ts,
          },
        ];
      }
      // Enquanto a aula estava cancelada, quem da a aula pode ter assumido outra no mesmo horario.
      if (date >= todayISO()) {
        const instructorId = effectiveInstructorId(g, sessionId, next);
        const change = sessionChange(sessionId, next);
        const when = { ...slot, start: change?.changedStart ?? slot.start, end: change?.changedEnd ?? slot.end };
        validateSubstituteConflict(sessionId, date, when, instructorId, instructorName(instructorId));
      }
      store.scheduleExceptions = next;
      auditLogService.record({
        action: "activated",
        target: { type: "class_group", id: g.id, label: g.name },
        predicate: `reativou a aula de ${brDate(date)} às ${slot.start} da turma ${g.name}`,
      });
      return clone(buildSessionDetail(sessionId));
    });
  },
};
