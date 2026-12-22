"use server";

import { revalidatePath } from "next/cache";
import { isValidPlatformLink, isValidPlatformText, PLATFORM_LINKS, PLATFORM_TEXTS } from "@gestarahub/contracts";
import { recordAudit } from "@/lib/server/audit";
import { isValidSenderName } from "@gestarahub/core/activation-emails";
import { readActivationSettings, writeActivationSettings } from "@/lib/server/activation-emails";
import { requireAdmin } from "@/lib/server/context";
import {
  findSpaceForPilot,
  isFlagKey,
  isRolloutKey,
  isRolloutMode,
  isSwitchKey,
  readFlags,
  readPlatformLinks,
  readPlatformTexts,
  readRollout,
  readSupportParams,
  supportParamDef,
  readSwitches,
  recordPilotChange,
  writeFlag,
  writePlatformLink,
  writePlatformText,
  writeRollout,
  writeSupportParam,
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

/** Liga ou desliga os e-mails automaticos de inicio (doc product/33). */
export async function setActivationEmailsAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("settings:manage");
  const enabled = formData.get("enabled") === "1";
  if ((await readActivationSettings()).enabled === enabled) return;
  await writeActivationSettings({ enabled });
  await recordAudit({ admin, action: enabled ? "settings.activation_on" : "settings.activation_off", before: { enabled: !enabled }, after: { enabled } });
  revalidatePath("/settings");
}

/** "Quem assina" os e-mails automaticos. Vazio assina "Equipe GestaraHub". */
export async function setActivationSenderAction(_prev: SettingsActionResult | null, formData: FormData): Promise<SettingsActionResult> {
  const { admin } = await requireAdmin("settings:manage");
  const value = String(formData.get("senderName") ?? "").trim().replace(/\s+/g, " ") || null;
  if (value && !isValidSenderName(value)) return { ok: false, error: "Use só o nome da pessoa, até 40 letras." };
  const before = (await readActivationSettings()).senderName;
  if (before === value) return { ok: true };
  await writeActivationSettings({ senderName: value });
  await recordAudit({ admin, action: "settings.activation_sender", before: { senderName: before }, after: { senderName: value } });
  revalidatePath("/settings");
  return { ok: true };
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

/**
 * Link do pagamento na Meta (10/12/2026): o modelo vale para todos os espacos
 * na proxima consulta da situacao na Meta. Vazio volta ao padrao.
 */
export async function setPlatformLinkAction(_prev: SettingsActionResult | null, formData: FormData): Promise<SettingsActionResult> {
  const { admin } = await requireAdmin("settings:manage");
  const def = PLATFORM_LINKS.find((l) => l.key === String(formData.get("key") ?? ""));
  if (!def) return { ok: false, error: "Link desconhecido." };
  // Vazio volta ao padrao.
  const value = String(formData.get("url") ?? "").trim() || def.defaultUrl;
  if (!isValidPlatformLink(value)) {
    return { ok: false, error: "Use um link https da Meta (facebook.com), sem espaços." };
  }
  const before = (await readPlatformLinks()).find((l) => l.def.key === def.key)?.value;
  if (before === value) return { ok: true };
  await writePlatformLink(def.key, value);
  await recordAudit({
    admin,
    action: "settings.platform_link",
    target: { key: def.key },
    before: { url: before },
    after: { url: value },
  });
  revalidatePath("/settings");
  return { ok: true };
}

/** Liga ou desliga uma oferta (ex.: Scale a venda), com confirmacao e Auditoria. */
export async function setFlagAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("settings:manage");
  const key = formData.get("key");
  if (!isFlagKey(key)) return;
  const on = formData.get("on") === "1";
  const before = (await readFlags()).find((f) => f.key === key)?.on;
  if (before === on) return;
  await writeFlag(key, on);
  await recordAudit({ admin, action: "settings.flag", target: { key }, before: { on: before }, after: { on } });
  revalidatePath("/settings");
}

/** Grava um texto da plataforma (contato, cota da Meta). Vazio volta ao padrao. */
export async function setPlatformTextAction(_prev: SettingsActionResult | null, formData: FormData): Promise<SettingsActionResult> {
  const { admin } = await requireAdmin("settings:manage");
  const def = PLATFORM_TEXTS.find((t) => t.key === String(formData.get("key") ?? ""));
  if (!def) return { ok: false, error: "Texto desconhecido." };
  const value = String(formData.get("value") ?? "").trim() || def.defaultValue;
  if (!isValidPlatformText(def.key, value)) {
    const hint = { email: "Informe um e-mail válido.", instagram_url: "Use o link https do perfil no Instagram.", count: "Informe só o número, sem pontos." };
    return { ok: false, error: hint[def.kind] };
  }
  const before = (await readPlatformTexts()).find((t) => t.def.key === def.key)?.value;
  if (before === value) return { ok: true };
  await writePlatformText(def.key, value);
  await recordAudit({ admin, action: "settings.platform_text", target: { key: def.key }, before: { value: before }, after: { value } });
  revalidatePath("/settings");
  return { ok: true };
}

/**
 * Parametro do suporte (doc technical/26 §6.11, 19/12/2026): numero inteiro
 * dentro dos limites, ou e-mail (vazio desliga os avisos). Valor em reais vira
 * centavos.
 */
export async function setSupportParamAction(_prev: SettingsActionResult | null, formData: FormData): Promise<SettingsActionResult> {
  const { admin } = await requireAdmin("settings:manage");
  const def = supportParamDef(String(formData.get("key") ?? ""));
  if (!def) return { ok: false, error: "Parâmetro desconhecido." };
  const raw = String(formData.get("value") ?? "").trim();
  let value: number | string;
  if (def.kind === "email") {
    if (raw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return { ok: false, error: "Informe um e-mail válido ou deixe vazio." };
    value = raw;
  } else {
    const n = def.money ? Math.round(Number(raw.replace(/\./g, "").replace(",", ".")) * 100) : Number(raw);
    const min = def.min ?? 0;
    const max = def.max ?? Number.MAX_SAFE_INTEGER;
    if (!raw || !Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
      return { ok: false, error: def.money ? "Informe um valor em reais." : `Informe um número de ${min} a ${max}.` };
    }
    value = n;
  }
  const before = (await readSupportParams()).find((p) => p.def.key === def.key)?.value;
  if (before === value) return { ok: true };
  await writeSupportParam(def.key, value);
  await recordAudit({ admin, action: "settings.support_param", target: { key: def.key }, before: { value: before }, after: { value } });
  revalidatePath("/settings");
  return { ok: true };
}
