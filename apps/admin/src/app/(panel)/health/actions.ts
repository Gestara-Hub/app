"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAudit } from "@/lib/server/audit";
import { requireAdmin } from "@/lib/server/context";
import { RERUNNABLE_JOBS, markKnown, rerunRoutine, unmarkKnown } from "@/lib/server/health";

/** "Erro conhecido" silencia o erro na lista do painel (o app dos clientes segue registrando). */
const fingerprint = z.string().min(8).max(200);

export async function markKnownAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("health:view");
  const parsed = fingerprint.safeParse(formData.get("fingerprint"));
  if (!parsed.success) return;
  await markKnown({ fingerprint: parsed.data, adminId: admin.id, adminName: admin.name });
  await recordAudit({ admin, action: "health.error_known", target: { fingerprint: parsed.data } });
  revalidatePath("/health", "layout");
}

export async function unmarkKnownAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("health:view");
  const parsed = fingerprint.safeParse(formData.get("fingerprint"));
  if (!parsed.success) return;
  await unmarkKnown(parsed.data);
  await recordAudit({ admin, action: "health.error_unknown", target: { fingerprint: parsed.data } });
  revalidatePath("/health", "layout");
}

/**
 * Roda uma rotina de novo (19/12/2026). So o proprietario (`settings:manage`):
 * a rotina mexe em todos os espacos. Idempotente; a execucao aparece na lista
 * em alguns segundos.
 */
export async function rerunRoutineAction(job: string): Promise<{ ok: boolean; message: string }> {
  const { admin } = await requireAdmin("settings:manage");
  const parsed = z.enum(RERUNNABLE_JOBS).safeParse(job);
  if (!parsed.success) return { ok: false, message: "Rotina desconhecida." };
  const called = await rerunRoutine(parsed.data);
  if (!called) return { ok: false, message: "Rotina não configurada neste ambiente (endereço do app ou segredo ausente)." };
  await recordAudit({ admin, action: "health.routine_rerun", target: { job: parsed.data } });
  revalidatePath("/health", "layout");
  return { ok: true, message: "Rotina pedida. A execução aparece na lista em alguns segundos." };
}
