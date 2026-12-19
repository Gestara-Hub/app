import type {
  ChangeSessionPayload,
  ClassSessionDetail,
  Id,
  ScheduleException,
  SubstituteInstructorPayload,
  TimeISO,
} from "@gestarahub/contracts";
import { teamWords } from "@/services/world/nouns";
import { apiError, newId, notFoundError, nowIso, validationError, writeOp } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { auditLogService } from "../audit/auditLogService";
import { brDate, clone, resolveSession } from "./classShared";
import { validateSubstituteConflict } from "./classValidation";
import { buildSessionDetail } from "./classViews";
import { calendarSessions, scheduleExceptions, sessionCancellation, sessionChange } from "./sessionCalendar";

/**
 * "Alterar aula" (doc product/32, etapa 2, 19/12/2026): outro horario e/ou
 * outra pessoa so naquela data. Grava uma excecao `changed` da aula; o id da
 * aula segue o do horario da grade, entao chamada, reservas, avulsas e pacote
 * nao mudam. O "Trocar professor" de antes e a mesma alteracao, so da pessoa
 * (`substituteInstructor` e `restorePrimaryInstructor` ficam por cima dela).
 */

const MAX_REASON = 120;

const overlaps = (aStart: TimeISO, aEnd: TimeISO, bStart: TimeISO, bEnd: TimeISO) => aStart < bEnd && bStart < aEnd;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface ChangeInput {
  start: TimeISO;
  end: TimeISO;
  instructorId: Id;
  reason?: string;
}

/** Grava (ou desfaz, quando nada muda) a alteracao da aula. */
function applyChange(sessionId: Id, input: ChangeInput): ClassSessionDetail {
  const { g, date, slot } = resolveSession(sessionId);
  if (!TIME.test(input.start)) throw validationError([{ field: "start", message: "Informe o início." }]);
  if (!TIME.test(input.end)) throw validationError([{ field: "end", message: "Informe o fim." }]);
  if (input.end <= input.start) throw validationError([{ field: "end", message: "O fim vem depois do início." }]);
  const reason = input.reason?.trim() || undefined;
  if (reason && reason.length > MAX_REASON) {
    throw validationError([{ field: "reason", message: `O motivo pode ter até ${MAX_REASON} caracteres.` }]);
  }
  const instructor = store.professionals.find((p) => p.id === input.instructorId);
  if (!instructor) throw notFoundError(`${teamWords().title} não encontrado.`);

  const timeChanged = input.start !== slot.start || input.end !== slot.end;
  const personChanged = instructor.id !== g.instructorId;
  const current = sessionChange(sessionId);
  const others = scheduleExceptions().filter((e) => e !== current);

  // Outra aula da mesma turma no mesmo dia nao pode ficar por cima.
  if (timeChanged) {
    const clash = calendarSessions([g], date, date).find(
      (s) => s.id !== sessionId && !s.canceledBy && overlaps(input.start, input.end, s.start, s.end),
    );
    if (clash) {
      throw apiError("CLASS_SCHEDULE_CONFLICT", `A turma já tem aula das ${clash.start} às ${clash.end} neste dia.`, {
        httpStatus: 409,
        fields: [{ field: "start", message: `A turma já tem aula das ${clash.start} às ${clash.end} neste dia.` }],
      });
    }
  }
  // Quem da a aula nao pode estar em outra aula no horario (o titular tambem, se o horario mudou).
  if (personChanged || timeChanged) {
    validateSubstituteConflict(sessionId, date, { ...slot, start: input.start, end: input.end }, instructor.id, instructor.name);
  }

  let next: ScheduleException[] = others;
  if (timeChanged || personChanged) {
    const ts = nowIso();
    const row: ScheduleException = {
      id: current?.id ?? newId(),
      organizationId: store.organization.id,
      unitId: g.unitId,
      kind: "changed",
      scope: "session",
      classGroupId: g.id,
      sessionStart: slot.start,
      startDate: date,
      endDate: date,
      ...(personChanged ? { instructorId: instructor.id } : {}),
      ...(timeChanged ? { changedStart: input.start, changedEnd: input.end } : {}),
      ...(reason ? { reason } : {}),
      createdAt: current?.createdAt ?? ts,
      updatedAt: ts,
    };
    next = [...others, row];
  }
  // Cancelada continua cancelada; a nao ser que a troca a tire do alcance
  // (ausencia de quem dava a aula: com outra pessoa, ela acontece).
  if (sessionCancellation(g, date, slot, next)) {
    throw apiError("VALIDATION", "Esta aula está cancelada. Para alterar, reative a aula.", { httpStatus: 422 });
  }
  store.scheduleExceptions = next;

  const parts = [
    timeChanged ? `${slot.start} para ${input.start}` : "",
    personChanged ? `com ${instructor.name}` : "",
  ].filter(Boolean);
  const head = `aula de ${brDate(date)} às ${slot.start} da turma ${g.name}`;
  auditLogService.record({
    action: "updated",
    target: { type: "class_group", id: g.id, label: g.name },
    predicate:
      parts.length > 0
        ? `alterou a ${head}: ${parts.join(", ")}${reason ? ` (motivo: ${reason})` : ""}`
        : current
          ? `desfez a alteração da ${head}`
          : `manteve a ${head} como estava`,
  });
  return clone(buildSessionDetail(sessionId));
}

/** Horario e pessoa como a aula esta hoje (para mexer so em um dos dois). */
function currentOf(sessionId: Id): ChangeInput {
  const { g, slot } = resolveSession(sessionId);
  const change = sessionChange(sessionId);
  return {
    start: change?.changedStart ?? slot.start,
    end: change?.changedEnd ?? slot.end,
    instructorId: change?.instructorId ?? g.instructorId,
    reason: change?.reason,
  };
}

export const sessionOverridesService = {
  /** "Alterar aula": horario e quem da a aula, so naquela data. Igual a grade e ao titular = desfaz. */
  changeSession(sessionId: Id, payload: ChangeSessionPayload): Promise<ClassSessionDetail> {
    return writeOp(async () => applyChange(sessionId, payload));
  },

  /** "Desfazer alteração": volta ao horario da grade e ao titular. */
  undoSessionChange(sessionId: Id): Promise<ClassSessionDetail> {
    return writeOp(async () => {
      const { g, slot } = resolveSession(sessionId);
      if (!sessionChange(sessionId)) throw apiError("VALIDATION", "Esta aula não está alterada.", { httpStatus: 422 });
      return applyChange(sessionId, { start: slot.start, end: slot.end, instructorId: g.instructorId });
    });
  },

  /** So a pessoa (o "Trocar professor" de antes): o horario fica como esta. */
  substituteInstructor(sessionId: Id, payload: SubstituteInstructorPayload): Promise<ClassSessionDetail> {
    return writeOp(async () => applyChange(sessionId, { ...currentOf(sessionId), ...payload }));
  },

  /** Volta o titular; o horario alterado, se houver, fica. */
  restorePrimaryInstructor(sessionId: Id): Promise<ClassSessionDetail> {
    return writeOp(async () => {
      const { g } = resolveSession(sessionId);
      const now = currentOf(sessionId);
      return applyChange(sessionId, { ...now, instructorId: g.instructorId, reason: now.reason });
    });
  },
};
