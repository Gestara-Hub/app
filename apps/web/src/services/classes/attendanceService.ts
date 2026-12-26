import { actorTeacherId, teacherSeesClassRoster } from "./teacherScope";
import type {
  Attendance,
  AttendanceChange,
  AttendanceStatus,
  AttendanceSummary,
  AbsenceStreakView,
  DateISO,
  Id,
} from "@gestarahub/contracts";
import { apiError, newId, nowIso, readOp, writeOp } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { assertTeacherSession } from "./teacherScope";
import { syncAttendanceUsage } from "./attendancePackageUsage";
import { todayISO, parseSessionId, resolveSession } from "./classShared";
import { assertSessionHeld } from "./sessionCalendar";

/** Marca um aluno na aula (dentro de uma gravacao ja aberta). */
function applyAttendanceMark(input: { sessionId: Id; studentId: Id; status: AttendanceStatus }): void {
  const { g, date, slot } = resolveSession(input.sessionId);
  assertTeacherSession(g, input.sessionId);
  assertSessionHeld(g, date, slot);
  if (date > todayISO()) {
    throw apiError("VALIDATION", "A chamada só pode ser feita no dia da aula ou depois.", {
      httpStatus: 422,
    });
  }
  const existing = store.attendances.find(
    (a) => a.sessionId === input.sessionId && a.studentId === input.studentId,
  );
  if (existing) {
    existing.status = input.status;
    existing.markedAt = nowIso();
  } else {
    const attendanceRecord: Attendance = {
      id: newId(),
      sessionId: input.sessionId,
      studentId: input.studentId,
      status: input.status,
      markedAt: nowIso(),
    };
    store.attendances.push(attendanceRecord);
  }

  // Pacote de aulas: presenca gasta, falta conforme o pacote, justificada nao.
  // Presenca e gasto do pacote na mesma transacao (nunca um sem o outro). O gasto
  // fica no saldo do pacote, fora da Auditoria (operacao do dia a dia, 07/12/2026).
  syncAttendanceUsage(input.sessionId, input.studentId, input.status);
}

/** Desmarca um aluno (dentro de uma gravacao ja aberta). */
function applyAttendanceClear(input: { sessionId: Id; studentId: Id }): void {
  const { g } = resolveSession(input.sessionId);
  assertTeacherSession(g, input.sessionId);

  store.attendances = store.attendances.filter(
    (a) => !(a.sessionId === input.sessionId && a.studentId === input.studentId),
  );
  // Apaga a presenca e devolve a aula do pacote na mesma transacao.
  syncAttendanceUsage(input.sessionId, input.studentId);
}

export const attendanceService = {
  markAttendance(input: {
    sessionId: Id;
    studentId: Id;
    status: AttendanceStatus;
  }): Promise<void> {
    return writeOp(async () => applyAttendanceMark(input));
  },

  /**
   * Varios alunos de uma vez ("Todos vieram", concluir a chamada): uma gravacao
   * so. Um por vez, cada um carregava o espaco inteiro no servidor (doc 19).
   */
  markManyAttendance(input: { sessionId: Id; studentIds: Id[]; status: AttendanceStatus }): Promise<void> {
    return writeOp(async () => {
      for (const studentId of input.studentIds) {
        applyAttendanceMark({ sessionId: input.sessionId, studentId, status: input.status });
      }
    });
  },

  /** Desmarca a presenca (volta a "a marcar") e devolve a aula do pacote, se gastou. */
  clearAttendance(input: { sessionId: Id; studentId: Id }): Promise<void> {
    return writeOp(async () => applyAttendanceClear(input));
  },

  /**
   * Botao "Salvar" da chamada (12/11/2026): os toques ficam na tela e vao numa
   * gravacao so, com status diferentes por aluno; `null` desmarca. Tudo ou nada.
   */
  saveAttendance(input: { sessionId: Id; changes: AttendanceChange[] }): Promise<void> {
    return writeOp(async () => {
      for (const change of input.changes) {
        if (change.status) {
          applyAttendanceMark({ sessionId: input.sessionId, studentId: change.studentId, status: change.status });
        } else {
          applyAttendanceClear({ sessionId: input.sessionId, studentId: change.studentId });
        }
      }
    });
  },

  getAttendanceSummary(date: DateISO): Promise<AttendanceSummary> {
    return readOp(async () => {
      let present = 0;
      let absent = 0;
      let justified = 0;
      for (const a of store.attendances) {
        const p = parseSessionId(a.sessionId);
        if (p && p.date === date) {
          if (a.status === "present") present += 1;
          else if (a.status === "absent") absent += 1;
          else if (a.status === "justified") justified += 1;
        }
      }
      return {
        present,
        absent,
        justified,
        total: present + absent + justified,
      };
    });
  },

  /**
   * Alunos ativos com pelo menos `minStreak` faltas seguidas nas turmas em que
   * estao matriculados (so aulas com chamada feita). Presenca ou falta
   * justificada encerram a sequencia. Mais faltas primeiro.
   */
  listAbsenceStreaks(minStreak = 3): Promise<AbsenceStreakView[]> {
    return readOp(async () => {
      // Pelo menos 1 falta (com 0 voltavam todos os alunos, com telefone) e, para
      // o professor, so as turmas dele (revisao geral de 31/10/2026, achado S4).
      const min = Math.max(1, Math.floor(Number(minStreak) || 1));
      const teacherId = actorTeacherId();
      const groupsByStudent = new Map<Id, Set<Id>>();
      for (const e of store.enrollments) {
        if (e.status !== "active") continue;
        if (teacherId !== undefined) {
          const g = store.classGroups.find((x) => x.id === e.classGroupId);
          if (!g || !teacherSeesClassRoster(g, teacherId)) continue;
        }
        const set = groupsByStudent.get(e.studentId) ?? new Set<Id>();
        set.add(e.classGroupId);
        groupsByStudent.set(e.studentId, set);
      }
      const result: AbsenceStreakView[] = [];
      for (const [studentId, groupIds] of groupsByStudent) {
        const client = store.clients.find((c) => c.id === studentId && c.status === "active");
        if (!client) continue;
        const marks = store.attendances
          .filter((a) => a.studentId === studentId)
          .map((a) => ({ status: a.status, session: parseSessionId(a.sessionId) }))
          .filter((m): m is { status: AttendanceStatus; session: NonNullable<ReturnType<typeof parseSessionId>> } =>
            Boolean(m.session && groupIds.has(m.session.classGroupId)),
          )
          .sort((a, b) => `${b.session.date}${b.session.start}`.localeCompare(`${a.session.date}${a.session.start}`));
        let streak = 0;
        let since = "";
        const lastAbsentOn = marks[0]?.status === "absent" ? marks[0].session.date : "";
        const groups = new Set<Id>();
        for (const m of marks) {
          if (m.status !== "absent") break;
          streak += 1;
          since = m.session.date;
          groups.add(m.session.classGroupId);
        }
        if (streak < min) continue;
        result.push({
          studentId,
          studentName: client.name,
          ...(client.phone ? { phone: client.phone } : {}),
          streak,
          since,
          ...(lastAbsentOn ? { lastAbsentOn } : {}),
          classGroupNames: [...groups]
            .map((id) => store.classGroups.find((g) => g.id === id)?.name)
            .filter((n): n is string => Boolean(n)),
        });
      }
      return result.sort((a, b) => b.streak - a.streak || a.studentName.localeCompare(b.studentName, "pt-BR"));
    });
  },
};
