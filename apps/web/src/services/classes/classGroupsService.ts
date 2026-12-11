import type {
  CancelClassResult,
  CancelEnrollmentChoices,
  ClassGroup,
  ClassGroupFilter,
  ClassGroupView,
  CreateClassGroup,
  Id,
  UpdateClassGroup,
} from "@gestarahub/contracts";
import { teamWords } from "@/services/world/nouns";
import { plural } from "@gestarahub/core/format";
import { hasEnded } from "@gestarahub/core/billing";
import { findInstructorConflicts, instructorConflictMessage } from "@gestarahub/core/scheduling";
import { addDays, format, parseISO } from "date-fns";
import {
  apiError,
  newId,
  notFoundError,
  nowIso,
  readOp,
  writeOp,
  textIncludes,
  validationError,
} from "@/services/world/ops";
import { store } from "@/services/world/store";
import { auditLogService } from "../audit/auditLogService";
import { cancelOnlinePaymentsForCharge } from "../onlinePayments";
import { actorTeacherId, teacherSeesClass } from "./teacherScope";
import { activeEnrollments, clone, todayISO, instructorName, SEP, parseSessionId, upcomingPeriod } from "./classShared";
import { BILLING_LOCKED_MESSAGE, COURSE_DATES_LOCKED_MESSAGE, lockedBillingChanges, normalizeBilling, validateGroup, sameSlots } from "./classValidation";
import { billingLocks, toGroupView } from "./classViews";
import { applyCancelChoices, assertCancelChoices } from "./enrollmentCancellation";

/**
 * Sem aulas daqui para frente: as reservas futuras da turma saem, e a avulsa em
 * aberto delas tambem (cancelada pelo sistema, nao e perda). Devolve quantas.
 */
function cancelFutureReservations(classGroupId: Id, note: string): number {
  const today = todayISO();
  let canceled = 0;
  for (const r of store.reservations) {
    const date = parseSessionId(r.sessionId)?.date;
    if (r.status !== "reserved" || !r.sessionId.startsWith(`${classGroupId}${SEP}`) || !date || date <= today) continue;
    r.status = "canceled";
    canceled += 1;
    const chargeId = r.chargeId || r.cobrancaId;
    const charge = chargeId ? store.charges.find((c) => c.id === chargeId) : undefined;
    if (charge && (charge.status === "pending" || charge.status === "overdue")) {
      charge.status = "canceled";
      charge.canceledBy = "system";
      charge.notes = note;
      charge.updatedAt = nowIso();
      cancelOnlinePaymentsForCharge(charge.id);
    }
  }
  return canceled;
}

const CLASS_CANCELED_NOTE = "Turma cancelada";

/** "a, b e c" */
function joinList(parts: string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}`;
}

export const classGroupsService = {
  list(filter?: ClassGroupFilter): Promise<ClassGroupView[]> {
    return readOp(async () => {
      let result = store.classGroups;
      if (filter?.search) {
        const term = filter.search;
        result = result.filter((g) => textIncludes(g.name, term));
      }
      if (filter?.modalityId) {
        result = result.filter((g) => g.modalityId === filter.modalityId);
      }
      if (filter?.instructorId) {
        result = result.filter((g) => g.instructorId === filter.instructorId);
      }
      if (filter?.status) {
        result = result.filter((g) => g.status === filter.status);
      }
      // Professor: so as turmas em que e o titular.
      const teacherId = actorTeacherId();
      if (teacherId !== undefined) result = result.filter((g) => teacherSeesClass(g, teacherId));
      return clone(
        [...result]
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
          .map(toGroupView),
      );
    });
  },

  getById(id: Id): Promise<ClassGroupView> {
    return readOp(async () => {
      const g = store.classGroups.find((x) => x.id === id);
      if (!g || !teacherSeesClass(g)) throw notFoundError("Turma não encontrada.");
      return clone(toGroupView(g));
    });
  },

  create(input: CreateClassGroup): Promise<ClassGroupView> {
    return writeOp(async () => {
      const payload = normalizeBilling(input);
      validateGroup(payload, undefined);
      const ts = nowIso();
      const g: ClassGroup = {
        ...payload,
        organizationId: store.organization.id,
        unitId: store.unit.id,
        id: newId(),
        createdAt: ts,
        updatedAt: ts,
      };

      store.classGroups.push(g);
      auditLogService.record({
        action: "created",
        target: { type: "class_group", id: g.id, label: g.name },
        predicate: `criou a turma ${g.name}`,
      });
      return clone(toGroupView(g));
    });
  },

  update(id: Id, payload: UpdateClassGroup): Promise<ClassGroupView> {
    return writeOp(async () => {
      const idx = store.classGroups.findIndex((x) => x.id === id);
      if (idx === -1) throw notFoundError("Turma não encontrada.");
      const current = store.classGroups[idx];
      // Com matricula ativa, a cobranca trava (25/11/2026; so ativa desde 27/11/2026):
      // mudar nao mexia nas parcelas ja geradas e ninguem percebia. Para mudar,
      // duplicar. No curso que ja comecou com alunos, as datas seguem travadas.
      const locks = billingLocks(current);
      const changed = lockedBillingChanges(current, payload).filter((field) =>
        field === "startDate" || field === "endDate" ? locks.courseDatesLocked : locks.billingLocked,
      );
      if (changed.length > 0) {
        throw validationError(
          changed.map((field) => ({
            field,
            message: locks.billingLocked ? BILLING_LOCKED_MESSAGE : COURSE_DATES_LOCKED_MESSAGE,
          })),
        );
      }
      const next = normalizeBilling({ ...current, ...payload });
      validateGroup(next, id);
      // Novo horario vale daqui para frente: a grade antiga fica para as aulas
      // passadas (e para as de hoje, se a chamada de hoje ja foi feita).
      if (payload.meetingSlots && !sameSlots(current.meetingSlots, payload.meetingSlots)) {
        const today = todayISO();
        const todayHasRecords = store.attendances.some((a) =>
          a.sessionId.startsWith(`${id}${SEP}${today}${SEP}`),
        );
        const until = todayHasRecords ? today : format(addDays(parseISO(today), -1), "yyyy-MM-dd");
        const history = current.scheduleHistory ?? [];
        if (current.startDate <= until && !history.some((v) => v.until >= until)) {
          next.scheduleHistory = [...history, { until, meetingSlots: current.meetingSlots }];
        }
      }

      store.classGroups[idx] = {
        ...next,
        updatedAt: nowIso(),
      };
      auditLogService.record({
        action: "updated",
        target: { type: "class_group", id, label: store.classGroups[idx].name },
        predicate: `atualizou a turma ${store.classGroups[idx].name}`,
      });
      return clone(toGroupView(store.classGroups[idx]));
    });
  },

  // Desativa uma turma (soft delete): preserva histórico, impede novas sessões.
  deactivate(id: Id): Promise<ClassGroupView> {
    return writeOp(async () => {
      const idx = store.classGroups.findIndex((x) => x.id === id);
      if (idx === -1) throw notFoundError("Turma não encontrada.");
      const g = store.classGroups[idx];
      if (g.status === "inactive") {
        throw validationError([
          { field: "status", message: "Turma já foi inativada." },
        ]);
      }
      // Com alunos ativos, nao inativa (25/11/2026): as matriculas e as cobrancas
      // ficavam em aberto numa turma parada. O caminho e mudar os alunos de turma
      // ou "Cancelar turma" (`cancelClass`, que pergunta o plano e as cobrancas).
      // Curso que ja terminou inativa livre: os alunos fizeram o curso.
      const students = activeEnrollments(id).length;
      if (students > 0 && !hasEnded(g, todayISO())) {
        const held = new Set(
          store.attendances.filter((a) => a.sessionId.startsWith(`${id}${SEP}`)).map((a) => a.sessionId),
        ).size;
        const who = plural(students, "aluno ativo", "alunos ativos");
        throw apiError(
          "VALIDATION",
          held > 0
            ? `A turma já teve ${plural(held, "aula", "aulas")} e tem ${who}. Mude os alunos de turma ou cancele a turma.`
            : `A turma tem ${who}. Mude os alunos de turma ou cancele a turma.`,
          { httpStatus: 422 },
        );
      }

      store.classGroups[idx] = {
        ...g,
        status: "inactive",
        updatedAt: nowIso(),
      };
      const canceledReservations = cancelFutureReservations(id, "Turma inativada");
      auditLogService.record({
        action: "inactivated",
        target: { type: "class_group", id, label: g.name },
        predicate: `inativou a turma ${g.name}${canceledReservations > 0 ? ` e cancelou ${plural(canceledReservations, "reserva futura", "reservas futuras")}` : ""}`,
      });
      return clone(toGroupView(store.classGroups[idx]));
    });
  },

  /**
   * Cancelar a turma (08/12/2026, doc product/11 "Cancelar turma"): encerra todas
   * as matriculas ativas e inativa a turma numa operacao so. O plano, as
   * cobrancas e o que ja foi pago seguem as escolhas da gaveta "Cancelar
   * matrícula" (as mesmas para todos); sem escolhas, a regra antiga. Tudo ou
   * nada: confere todos os alunos antes de gravar o primeiro. A lista de espera
   * e as reservas futuras tambem saem. O estorno fica com a tela, um por vez.
   */
  cancelClass(id: Id, choices?: CancelEnrollmentChoices): Promise<CancelClassResult> {
    return writeOp(async () => {
      const idx = store.classGroups.findIndex((x) => x.id === id);
      if (idx === -1) throw notFoundError("Turma não encontrada.");
      const g = store.classGroups[idx];
      if (g.status === "inactive") {
        throw validationError([{ field: "status", message: "Turma já foi inativada." }]);
      }
      const today = todayISO();
      // Curso que ja terminou foi dado: nao ha o que cancelar, so inativar.
      if (hasEnded(g, today)) {
        throw apiError("VALIDATION", "Esta turma já terminou. Para tirar da lista, inative.", { httpStatus: 422 });
      }
      const enrollments = activeEnrollments(id);
      if (choices) for (const e of enrollments) assertCancelChoices(e, today, choices);

      const ts = nowIso();
      let plansEnded = 0;
      let canceledCharges = 0;
      for (const e of enrollments) {
        // Escolhas antes de mexer na matricula: a previa olha as outras turmas do aluno.
        const money = applyCancelChoices(e, today, choices, CLASS_CANCELED_NOTE);
        e.status = "canceled";
        e.canceledAt = ts;
        e.cancellationReason = CLASS_CANCELED_NOTE;
        if (money.planEnded) plansEnded += 1;
        canceledCharges += money.canceledCharges;
      }
      for (const w of store.waitlist) {
        if (w.classGroupId === id && w.status === "waiting") w.status = "canceled";
      }
      const canceledReservations = cancelFutureReservations(id, CLASS_CANCELED_NOTE);
      store.classGroups[idx] = { ...g, status: "inactive", updatedAt: ts };

      const details = [
        enrollments.length > 0 ? `encerrou ${plural(enrollments.length, "matrícula", "matrículas")}` : "",
        plansEnded > 0 ? `encerrou ${plural(plansEnded, "plano", "planos")}` : "",
        canceledCharges > 0 ? `cancelou ${plural(canceledCharges, "cobrança", "cobranças")}` : "",
        canceledReservations > 0 ? `cancelou ${plural(canceledReservations, "reserva futura", "reservas futuras")}` : "",
      ].filter(Boolean);
      auditLogService.record({
        action: "cancelled",
        target: { type: "class_group", id, label: g.name },
        predicate: `cancelou a turma ${g.name}${details.length > 0 ? ` (${joinList(details)})` : ""}`,
      });
      return { canceledEnrollments: enrollments.length, plansEnded, canceledCharges };
    });
  },

  // Reativa uma turma inativada.
  reactivate(id: Id): Promise<ClassGroupView> {
    return writeOp(async () => {
      const idx = store.classGroups.findIndex((x) => x.id === id);
      if (idx === -1) throw notFoundError("Turma não encontrada.");
      const g = store.classGroups[idx];
      // Enquanto inativa, o horario pode ter sido ocupado por outra turma do instrutor.
      const [conflict] = findInstructorConflicts(
        g.meetingSlots,
        g.instructorId,
        store.classGroups,
        g.id,
        upcomingPeriod(g.startDate, g.endDate),
      );
      if (conflict) {
        throw apiError(
          "CLASS_SCHEDULE_CONFLICT",
          instructorConflictMessage(instructorName(g.instructorId) || `O ${teamWords().lower}`, conflict, teamWords().lower),
          { httpStatus: 409 },
        );
      }

      store.classGroups[idx] = {
        ...g,
        status: "active",
        updatedAt: nowIso(),
      };
      auditLogService.record({
        action: "activated",
        target: { type: "class_group", id, label: g.name },
        predicate: `reativou a turma ${g.name}`,
      });
      return clone(toGroupView(store.classGroups[idx]));
    });
  },
};
