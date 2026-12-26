import type { ClassGroup } from "@gestarahub/contracts";
import { addDays, format, subDays } from "date-fns";
import { onlyActiveSpaces } from "../server/spaceStatus";
import { mapWithConcurrency } from "@/lib/concurrency";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { selectAllRows } from "@/lib/supabase/select-all";
import type { MethodSlice } from "../world/slices";
import { runInWorld } from "../world/runWorld";
import { sessionIdsInRange } from "../classes/classSlices";
import { cronContext } from "./billingRemindersCron";
import { runRetentionAutomations, type RetentionRunResult } from "./retentionAutomations";
import { reportError, dbError } from "@/lib/log";

/**
 * "Sentimos sua falta", "Pacote acabando" e "Evento amanha" automaticos na
 * rotina de hora em hora (doc product/25, 26/12/2026), como os parabens.
 * Modulo so do servidor.
 */

/** Faltas seguidas: as presencas dos ultimos 120 dias (a mesma janela do sino). */
const STREAK_WINDOW_DAYS = 120;

/** Recorte: alunos, turmas, presencas recentes, pacotes, eventos, modelos e so as mensagens destes gatilhos. */
export const retentionAutomationsSlice: MethodSlice = async (_args, load) => {
  const [groups] = await Promise.all([
    load.all("classGroups") as unknown as Promise<ClassGroup[]>,
    load.all("clients"),
    load.all("enrollments"),
    load.all("studentPackages"),
    load.all("lessonPackages"),
    load.all("events"),
    load.all("eventSessions"),
    load.all("eventRegistrations"),
    load.all("messageTemplates"),
    load.where("messageLogs", "trigger", ["absence_alert", "package_ending", "event_reminder"]),
  ]);
  const today = new Date();
  await load.where(
    "attendances",
    "sessionId",
    sessionIdsInRange(groups, format(subDays(today, STREAK_WINDOW_DAYS), "yyyy-MM-dd"), format(addDays(today, 1), "yyyy-MM-dd")),
  );
};

const CONCURRENCY = 4;

/** Os tres automaticos de um espaco. */
export async function runRetentionAutomationsFor(organizationId: string): Promise<RetentionRunResult> {
  const ctx = await cronContext(organizationId);
  if (!ctx) return { absence: 0, packages: 0, events: 0 };
  return runInWorld(ctx, async () => runRetentionAutomations(), {
    fn: retentionAutomationsSlice,
    args: [],
    name: "cron.retentionAutomations",
  });
}

/** Todos os espacos com o WhatsApp oficial conectado. */
export async function runAllRetentionAutomations(
  deadline: number,
): Promise<RetentionRunResult & { failures: number; skipped: number }> {
  const admin = createSupabaseAdminClient();
  const { data: connections, error } = await selectAllRows(
    () => admin.from("whatsapp_connections").select("organization_id").eq("official_status", "connected"),
    { tieBreaker: "organization_id" },
  );
  if (error) throw dbError("automáticos de relacionamento: leitura das conexões", error);
  const result = { absence: 0, packages: 0, events: 0, failures: 0, skipped: 0 };
  // Espaco inativo ou com a exclusao agendada nao recebe envio automatico.
  const spaces = await onlyActiveSpaces(admin, connections);
  const run = await mapWithConcurrency(
    spaces,
    CONCURRENCY,
    async (row) => {
      try {
        const sent = await runRetentionAutomationsFor(String(row.organization_id));
        result.absence += sent.absence;
        result.packages += sent.packages;
        result.events += sent.events;
      } catch (err) {
        await reportError("cron.hourly.relacionamento", err, { source: "cron", organizationId: String(row.organization_id) });
        result.failures += 1;
      }
    },
    { deadline },
  );
  result.skipped = run.skipped;
  return result;
}
