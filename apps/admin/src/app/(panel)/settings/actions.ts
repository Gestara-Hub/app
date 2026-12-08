"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/server/audit";
import { requireAdmin } from "@/lib/server/context";
import {
  findSpaceForPilot,
  isRolloutKey,
  isRolloutMode,
  isSwitchKey,
  readRollout,
  readSwitches,
  recordPilotChange,
  writeRollout,
  writeSwitch,
} from "@/lib/server/platform-settings";

/** Resultado para a tela (so o que precisa de mensagem; o resto so recarrega). */
export type SettingsActionResult = { ok: true } | { ok: false; error: string };

/** Liga ou desliga um interruptor de emergencia (com confirmacao na tela e Auditoria). */
export async function setSwitchAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("settings:manage");
  const key = formData.get("key");
  if (!isSwitchKey(key)) return;
  const enabled = formData.get("enabled") === "1";
  const before = (await readSwitches())[key];
  if (before === enabled) return;
  await writeSwitch(key, enabled);
  await recordAudit({
    admin,
    action: enabled ? "settings.switch_on" : "settings.switch_off",
    target: { key },
    before: { enabled: before },
    after: { enabled },
  });
  revalidatePath("/settings");
}

/** Muda o modo da liberacao (ninguem, piloto, todos). */
export async function setRolloutModeAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("settings:manage");
  const feature = formData.get("feature");
  const mode = formData.get("mode");
  if (!isRolloutKey(feature) || !isRolloutMode(mode)) return;
  const current = await readRollout(feature);
  if (current.mode === mode) return;
  await writeRollout(feature, mode, current.organizationIds);
  await recordAudit({ admin, action: "settings.rollout_mode", target: { feature }, before: { mode: current.mode }, after: { mode } });
  revalidatePath("/settings");
}

/** Poe um espaco na lista do piloto, pelo id ou por um nome que so ele tem. */
export async function addPilotSpaceAction(_prev: SettingsActionResult | null, formData: FormData): Promise<SettingsActionResult> {
  const { admin } = await requireAdmin("settings:manage");
  const feature = formData.get("feature");
  if (!isRolloutKey(feature)) return { ok: false, error: "Novidade inválida." };
  const found = await findSpaceForPilot(String(formData.get("space") ?? ""));
  if (found === "none") return { ok: false, error: "Nenhum espaço com esse id ou nome." };
  if (found === "many") return { ok: false, error: "Mais de um espaço com esse nome. Use o id." };
  const current = await readRollout(feature);
  if (current.organizationIds.includes(found.id)) return { ok: false, error: "Esse espaço já está no piloto." };
  await writeRollout(feature, current.mode, [...current.organizationIds, found.id]);
  await recordAudit({ admin, action: "settings.rollout_pilot_add", organizationId: found.id, target: { feature } });
  await recordPilotChange(found.id, feature, true).catch((error: unknown) => console.error("[settings] Piloto fora da Auditoria do espaço:", error));
  revalidatePath("/settings");
  return { ok: true };
}

export async function removePilotSpaceAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("settings:manage");
  const feature = formData.get("feature");
  const organizationId = String(formData.get("organizationId") ?? "");
  if (!isRolloutKey(feature) || !organizationId) return;
  const current = await readRollout(feature);
  if (!current.organizationIds.includes(organizationId)) return;
  await writeRollout(feature, current.mode, current.organizationIds.filter((id) => id !== organizationId));
  await recordAudit({ admin, action: "settings.rollout_pilot_remove", organizationId, target: { feature } });
  await recordPilotChange(organizationId, feature, false).catch((error: unknown) => console.error("[settings] Piloto fora da Auditoria do espaço:", error));
  revalidatePath("/settings");
}
