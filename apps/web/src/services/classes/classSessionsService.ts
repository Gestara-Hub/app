import type { ClassSessionDetail, DateISO, Id } from "@gestarahub/contracts";
import { notFoundError, readOp } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { actorTeacherId, teacherSeesSession } from "./teacherScope";
import { clone, resolveSession } from "./classShared";
import { calendarSessions } from "./sessionCalendar";
import {
  toSessionView,
  buildRoster,
  type ClassSessionListItem,
  buildSessionDetail,
} from "./classViews";

export const classSessionsService = {
  // --- Sessoes (geradas) + presenca --------------------------------------
  listSessions(filter: {
    classGroupId?: Id;
    dateFrom: DateISO;
    dateTo: DateISO;
  }): Promise<ClassSessionListItem[]> {
    return readOp(async () => {
      const groups = store.classGroups.filter(
        (g) =>
          g.status === "active" &&
          (!filter.classGroupId || g.id === filter.classGroupId),
      );
      const out: ClassSessionListItem[] = [];
      // Professor: aulas das turmas dele e as que ele substitui.
      const teacherId = actorTeacherId();
      // As canceladas vem junto: a tela mostra "Cancelada" em vez de sumir com a aula.
      for (const s of calendarSessions(groups, filter.dateFrom, filter.dateTo)) {
        if (!teacherSeesSession(s.g, s.id, teacherId)) continue;
        const view = toSessionView(s.g, s.date, s.slot);
        out.push({
          ...view,
          capacity: s.g.capacity,
          occupiedCount: buildRoster(s.g, view.id, s.date).length,
        });
      }
      return clone(out);
    });
  },

  getSession(id: Id): Promise<ClassSessionDetail> {
    return readOp(async () => {
      const { g } = resolveSession(id);
      if (!teacherSeesSession(g, id)) throw notFoundError("Aula não encontrada.");
      return clone(buildSessionDetail(id));
    });
  },
};
