import type { DateISO, Id, StudentRiskView } from "@gestarahub/contracts";
import { addDays, format, parseISO } from "date-fns";
import { dateInSpace } from "@gestarahub/core/date";
import { can } from "@/lib/permissions";
import { selectEndingPackages } from "@/lib/package-ending";
import { store } from "@/services/world/store";
import { getCurrentActor } from "@/services/world/actor";
import { parseSessionId } from "../classes/classShared";
import { tenantHasFeature } from "../subscription/subscriptionService";
import { RISK_BEFORE_DAYS, RISK_RECENT_DAYS, studentRiskOf } from "./studentRiskRules";

/**
 * Alunos em risco do espaco (doc product/35), a partir do store: matriculas
 * ativas, chamadas dos ultimos 90 dias, cobrancas em atraso (so para quem ve o
 * financeiro) e pacotes que acabaram. So no Pro (`student_risk`).
 */
export function studentRisks(visibleIds: ReadonlySet<Id>, today: DateISO = dateInSpace()): StudentRiskView[] {
  if (!tenantHasFeature("student_risk")) return [];
  const actor = getCurrentActor();
  const seesMoney = !actor || can(actor.profile, "billing:view");
  const from = format(addDays(parseISO(today), -(RISK_RECENT_DAYS + RISK_BEFORE_DAYS)), "yyyy-MM-dd");

  // Marcacoes da janela, por aluno, e os dias com chamada de cada turma.
  const marksOf = new Map<Id, { classGroupId: Id; date: DateISO; status: (typeof store.attendances)[number]["status"] }[]>();
  const rollCallDays = new Map<Id, DateISO[]>();
  for (const a of store.attendances) {
    const session = parseSessionId(a.sessionId);
    if (!session || session.date < from || session.date > today) continue;
    const mark = { classGroupId: session.classGroupId, date: session.date, status: a.status };
    marksOf.set(a.studentId, [...(marksOf.get(a.studentId) ?? []), mark]);
    const days = rollCallDays.get(session.classGroupId) ?? [];
    if (!days.includes(session.date)) days.push(session.date);
    rollCallDays.set(session.classGroupId, days);
  }

  const ended = new Set(
    selectEndingPackages(store.studentPackages ?? [], today)
      .filter((p) => p.reason === "expired" || p.reason === "used_up")
      .map((p) => p.pkg.studentId),
  );

  const out: StudentRiskView[] = [];
  for (const client of store.clients) {
    if (client.status !== "active" || !visibleIds.has(client.id)) continue;
    const enrollments = store.enrollments
      .filter((e) => e.studentId === client.id && e.status === "active")
      .map((e) => ({ classGroupId: e.classGroupId, enrolledOn: dateInSpace(e.enrolledAt) }));
    const overdueDueDates = seesMoney
      ? store.charges.filter((c) => c.studentId === client.id && c.status === "overdue").map((c) => c.dueDate)
      : [];
    const risk = studentRiskOf(
      {
        studentId: client.id,
        enrollments,
        marks: marksOf.get(client.id) ?? [],
        rollCallDays,
        overdueDueDates,
        packageEnded: ended.has(client.id),
      },
      today,
    );
    if (risk) out.push(risk);
  }
  return out;
}
