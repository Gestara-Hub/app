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
import { sql } from "./db";

/**
 * Configuracoes da plataforma (07/12/2026, doc technical/26): interruptores de
 * emergencia (booleanos em platform.settings) e liberacao por espaco
 * (platform.feature_rollouts). O app le pela `public.platform_switches()` com
 * cache de 30 s.
 */

export async function readSwitches(): Promise<Record<PlatformSwitchKey, boolean>> {
  const keys = PLATFORM_SWITCHES.map((s) => s.key);
  const rows = await sql()<{ key: string; value: unknown }[]>`select key, value from platform.settings where key = any(${keys})`;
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
  const keys = PLATFORM_LINKS.map((l) => l.key);
  const rows = await sql()<{ key: string; value: unknown; updated_at: Date | null }[]>`
    select key, value, updated_at from platform.settings where key = any(${keys})`;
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
  const keys = PLATFORM_FLAGS.map((f) => f.key);
  const rows = await sql()<{ key: string; value: unknown; updated_at: Date | null }[]>`
    select key, value, updated_at from platform.settings where key = any(${keys})`;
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
  const keys = PLATFORM_TEXTS.map((t) => t.key);
  const rows = await sql()<{ key: string; value: unknown; updated_at: Date | null }[]>`
    select key, value, updated_at from platform.settings where key = any(${keys})`;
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
