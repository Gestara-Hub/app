import type { AttendanceStatus, Id } from "@gestarahub/contracts";
import { store } from "@/services/world/store";
import { hasPackageUsage, syncPackageUsage } from "../billing";
import { parseSessionId } from "./classShared";
import { buildRoster, paysWithPackage } from "./classViews";

/**
 * Acerta o pacote do aluno com a chamada desta aula (gasta, troca o motivo ou
 * devolve). `status` ausente = presenca desmarcada.
 */
export function syncAttendanceUsage(sessionId: Id, studentId: Id, status?: AttendanceStatus) {
  const p = parseSessionId(sessionId);
  const g = p ? store.classGroups.find((x) => x.id === p.classGroupId) : undefined;
  if (!p || !g) return "none" as const;
  const kind = buildRoster(g, sessionId, p.date).find((r) => r.studentId === studentId)?.kind;
  // Aula que ja gastou pacote segue no pacote mesmo depois de o aluno passar
  // a pagar com mensalidade (remarcar nao devolve a aula; desmarcar devolve).
  const byPackage = paysWithPackage(g, kind, studentId) || hasPackageUsage(studentId, sessionId);
  return syncPackageUsage({
    studentId,
    sessionId,
    classGroupId: g.id,
    modalityId: g.modalityId,
    date: p.date,
    status: byPackage ? status : undefined,
  });
}
