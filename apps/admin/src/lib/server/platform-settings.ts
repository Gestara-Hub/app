import "server-only";
import {
  FEATURE_ROLLOUT_KEYS,
  PLATFORM_SWITCHES,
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
