import type { DateISO, FormerStudentView, Id } from "@gestarahub/contracts";
import { dateInSpace } from "@gestarahub/core/date";
import { store } from "@/services/world/store";
import { tenantHasFeature } from "../subscription/subscriptionService";
import { formerStudentOf } from "./formerStudentRules";

/**
 * Ex-alunos para chamar de volta (doc product/36), a partir do store:
 * matriculas encerradas e pacotes. So no Pro (`win_back`).
 */
export function formerStudents(visibleIds: ReadonlySet<Id>, today: DateISO = dateInSpace()): FormerStudentView[] {
  if (!tenantHasFeature("win_back")) return [];
  const inUse = new Set(
    (store.studentPackages ?? [])
      .filter((p) => p.status === "active" && p.lessonsUsed < p.lessonsTotal && (!p.expiresAt || p.expiresAt >= today))
      .map((p) => p.studentId),
  );
  const byStudent = new Map<Id, typeof store.enrollments>();
  for (const e of store.enrollments) byStudent.set(e.studentId, [...(byStudent.get(e.studentId) ?? []), e]);

  const out: FormerStudentView[] = [];
  for (const client of store.clients) {
    if (!visibleIds.has(client.id)) continue;
    const former = formerStudentOf(
      {
        studentId: client.id,
        enrollments: (byStudent.get(client.id) ?? []).map((e) => ({
          status: e.status,
          endedOn: e.canceledAt ? dateInSpace(e.canceledAt) : undefined,
          cancellationReason: e.cancellationReason,
          movedToClassGroupId: e.movedToClassGroupId,
        })),
        packageInUse: inUse.has(client.id),
      },
      today,
    );
    if (former) out.push(former);
  }
  return out.sort((a, b) => a.daysAway - b.daysAway);
}
