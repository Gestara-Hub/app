import "server-only";
import {
  FEATURE_ROLLOUT_KEYS,
  PLATFORM_FLAGS,
  PLATFORM_LINKS,
  PLATFORM_TEXTS,
  resolvePlatformText,
  type PlatformFlagKey,
  type PlatformTextDef,
  type PlatformTextKey,
  PLATFORM_SWITCHES,
  type PlatformLinkDef,
  type PlatformLinkKey,
  type FeatureRolloutKey,
  type FeatureRolloutMode,
  type PlatformSwitchKey,
} from "@gestarahub/contracts";
import { cache } from "react";
import { sql } from "./db";

/**
 * Configuracoes da plataforma (07/12/2026, doc technical/26): interruptores de
 * emergencia (booleanos em platform.settings) e liberacao por espaco
 * (platform.feature_rollouts). O app le pela `public.platform_switches()` com
 * cache de 30 s.
 */

/** Todas as linhas de `platform.settings` numa consulta so, uma vez por tela. */
export const readSettingRows = cache(
  async () => sql()<{ key: string; value: unknown; updated_at: Date | null }[]>`select key, value, updated_at from platform.settings`,
);

export async function readSwitches(): Promise<Record<PlatformSwitchKey, boolean>> {
  const rows = await readSettingRows();
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(
    PLATFORM_SWITCHES.map((s) => {
      const value = stored.get(s.key);
      return [s.key, typeof value === "boolean" ? value : s.defaultValue];
    }),
  ) as Record<PlatformSwitchKey, boolean>;
}

export function isSwitchKey(value: unknown): value is PlatformSwitchKey {
  return PLATFORM_SWITCHES.some((s) => s.key === value);
}

export async function writeSwitch(key: PlatformSwitchKey, enabled: boolean): Promise<void> {
  await sql()`
    insert into platform.settings (key, value, updated_at) values (${key}, ${sql().json(enabled)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

export interface RolloutView {
  feature: FeatureRolloutKey;
  mode: FeatureRolloutMode;
  spaces: { id: string; name: string }[];
  updatedAt: Date | null;
}

export function isRolloutKey(value: unknown): value is FeatureRolloutKey {
  return FEATURE_ROLLOUT_KEYS.includes(value as FeatureRolloutKey);
}

export function isRolloutMode(value: unknown): value is FeatureRolloutMode {
  return value === "off" || value === "pilot" || value === "all";
}

export async function readRollouts(): Promise<RolloutView[]> {
  const rows = await sql()<{ feature: string; mode: FeatureRolloutMode; organization_ids: string[]; updated_at: Date }[]>`
    select feature, mode, organization_ids, updated_at from platform.feature_rollouts`;
  const byFeature = new Map(rows.map((r) => [r.feature, r]));
  const ids = [...new Set(rows.flatMap((r) => r.organization_ids))];
  const names = ids.length
    ? await sql()<{ id: string; name: string }[]>`select id, name from public.organizations where id = any(${ids})`
    : [];
  const nameOf = new Map(names.map((n) => [n.id, n.name]));
  return FEATURE_ROLLOUT_KEYS.map((feature) => {
    const row = byFeature.get(feature);
    return {
      feature,
      mode: row?.mode ?? "off",
      spaces: (row?.organization_ids ?? []).map((id) => ({ id, name: nameOf.get(id) ?? "Espaço removido" })),
      updatedAt: row?.updated_at ?? null,
    };
  });
}

export async function readRollout(feature: FeatureRolloutKey): Promise<{ mode: FeatureRolloutMode; organizationIds: string[] }> {
  const rows = await sql()<{ mode: FeatureRolloutMode; organization_ids: string[] }[]>`
    select mode, organization_ids from platform.feature_rollouts where feature = ${feature}`;
  return { mode: rows[0]?.mode ?? "off", organizationIds: rows[0]?.organization_ids ?? [] };
}

export async function writeRollout(feature: FeatureRolloutKey, mode: FeatureRolloutMode, organizationIds: string[]): Promise<void> {
  await sql()`
    insert into platform.feature_rollouts (feature, mode, organization_ids, updated_at)
    values (${feature}, ${mode}, ${organizationIds}, now())
    on conflict (feature) do update set mode = excluded.mode, organization_ids = excluded.organization_ids, updated_at = now()`;
}

/** Nome de cada novidade (tela e Auditoria do espaco). */
export const ROLLOUT_LABEL: Record<FeatureRolloutKey, string> = {
  student_area: "Área do aluno e do professor",
};

/**
 * Piloto mudou: registra na Auditoria do espaco pela funcao do banco (o papel
 * do painel nao escreve no `public`). Falha aqui nao desfaz a mudanca.
 */
export async function recordPilotChange(organizationId: string, feature: FeatureRolloutKey, added: boolean): Promise<void> {
  await sql()`select platform.record_pilot_change(${organizationId}, ${feature}, ${ROLLOUT_LABEL[feature]}, ${added})`;
}

/** Espaco pelo id exato ou por um nome que so um espaco tem. */
export async function findSpaceForPilot(query: string): Promise<{ id: string; name: string } | "none" | "many"> {
  const q = query.trim();
  if (!q) return "none";
  const byId = await sql()<{ id: string; name: string }[]>`select id, name from public.organizations where id = ${q}`;
  if (byId[0]) return byId[0];
  const byName = await sql()<{ id: string; name: string }[]>`
    select id, name from public.organizations where name ilike ${`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`} limit 2`;
  if (byName.length === 0) return "none";
  return byName.length > 1 ? "many" : byName[0];
}

/** Links da Meta editaveis (texto em platform.settings; sem a linha, o padrao), 10/12/2026. */
export async function readPlatformLinks(): Promise<
  { def: PlatformLinkDef; value: string; updatedAt: Date | null }[]
> {
  const rows = await readSettingRows();
  return PLATFORM_LINKS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    return {
      def,
      value: typeof row?.value === "string" && row.value ? row.value : def.defaultUrl,
      updatedAt: row?.updated_at ?? null,
    };
  });
}

export async function writePlatformLink(key: PlatformLinkKey, value: string): Promise<void> {
  await sql()`
    insert into platform.settings (key, value, updated_at) values (${key}, ${sql().json(value)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

/** Ofertas (booleanos que ligam o que esta a venda, 10/12/2026). */
export async function readFlags(): Promise<{ key: PlatformFlagKey; on: boolean; updatedAt: Date | null }[]> {
  const rows = await readSettingRows();
  return PLATFORM_FLAGS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    return { key: def.key, on: typeof row?.value === "boolean" ? row.value : def.defaultValue, updatedAt: row?.updated_at ?? null };
  });
}

export function isFlagKey(value: unknown): value is PlatformFlagKey {
  return PLATFORM_FLAGS.some((f) => f.key === value);
}

export async function writeFlag(key: PlatformFlagKey, on: boolean): Promise<void> {
  await sql()`
    insert into platform.settings (key, value, updated_at) values (${key}, ${sql().json(on)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

/** Textos da plataforma (contato e numeros de terceiros, 10/12/2026). */
export async function readPlatformTexts(): Promise<{ def: PlatformTextDef; value: string; updatedAt: Date | null }[]> {
  const rows = await readSettingRows();
  return PLATFORM_TEXTS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    return { def, value: resolvePlatformText(def.key, row?.value), updatedAt: row?.updated_at ?? null };
  });
}

export async function writePlatformText(key: PlatformTextKey, value: string): Promise<void> {
  await sql()`
    insert into platform.settings (key, value, updated_at) values (${key}, ${sql().json(value)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

/**
 * Parametros do suporte (doc technical/26 §6.11, 19/12/2026): ate aqui so
 * mudavam por SQL. Numeros ficam como numero no jsonb (as funcoes do banco leem
 * `(value)::int`); o e-mail, como texto.
 */
export interface SupportParamDef {
  key: string;
  label: string;
  usedIn: string;
  kind: "int" | "email";
  min?: number;
  max?: number;
  defaultValue: number | string;
  /** Mostrado e digitado em reais; guardado em centavos. */
  money?: boolean;
}

export const SUPPORT_PARAMS: readonly SupportParamDef[] = [
  { key: "support.reply_target_business_days", label: "Meta de resposta (dias úteis)", usedIn: "Selo do prazo nas conversas e resumo diário do suporte.", kind: "int", min: 1, max: 10, defaultValue: 2 },
  { key: "support.notify_email", label: "E-mail que recebe os avisos do suporte", usedIn: "Conversa nova, pedido de pessoa e resumo diário. Vazio: ninguém recebe.", kind: "email", defaultValue: "" },
  { key: "support.bot_daily_messages_per_user", label: "Mensagens ao assistente por pessoa, por dia", usedIn: "Depois disso a pessoa fala com a equipe.", kind: "int", min: 1, max: 1000, defaultValue: 30 },
  { key: "support.bot_daily_messages_per_space", label: "Mensagens ao assistente por espaço, por dia", usedIn: "Soma de todas as pessoas do espaço.", kind: "int", min: 1, max: 10000, defaultValue: 150 },
  { key: "support.bot_monthly_budget_cents", label: "Orçamento do assistente por mês (R$)", usedIn: "Passou disso, o assistente para até o mês seguinte.", kind: "int", min: 0, max: 10_000_000, defaultValue: 15000, money: true },
];

export function supportParamDef(key: string): SupportParamDef | undefined {
  return SUPPORT_PARAMS.find((p) => p.key === key);
}

/** Valor guardado (se valido) ou o padrao. */
function resolveSupportParam(def: SupportParamDef, stored: unknown): number | string {
  if (def.kind === "email") return typeof stored === "string" ? stored.trim() : String(def.defaultValue);
  const n = typeof stored === "number" ? stored : Number(stored);
  return Number.isInteger(n) && n >= (def.min ?? 0) && n <= (def.max ?? Number.MAX_SAFE_INTEGER) ? n : def.defaultValue;
}

export async function readSupportParams(): Promise<{ def: SupportParamDef; value: number | string; updatedAt: Date | null }[]> {
  const rows = await readSettingRows();
  return SUPPORT_PARAMS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    return { def, value: resolveSupportParam(def, row?.value), updatedAt: row?.updated_at ?? null };
  });
}

/** Meta de resposta do suporte em dias uteis (padrao 2). */
export async function readReplyTargetDays(): Promise<number> {
  const found = (await readSupportParams()).find((p) => p.def.key === "support.reply_target_business_days");
  return Number(found?.value ?? 2);
}

export async function writeSupportParam(key: string, value: number | string): Promise<void> {
  await sql()`
    insert into platform.settings (key, value, updated_at) values (${key}, ${sql().json(value)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}
