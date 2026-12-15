import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * O espaco atende pelas paginas publicas (cobranca, evento, ingresso,
 * certificado, consentimento)? So o ativo: inativo pelo painel ou com a
 * exclusao agendada (Zona de perigo, doc product/24 §8.3), o link nao abre.
 */
export async function spaceOpenForPublic(admin: SupabaseClient, organizationId: string | null | undefined): Promise<boolean> {
  if (!organizationId) return false;
  const { data } = await admin.from("organizations").select("status").eq("id", organizationId).maybeSingle();
  return data?.status === "active";
}

/**
 * Dos espacos listados, so os ativos (rotinas por hora: lembretes de cobranca,
 * parabens). Inativo ou com a exclusao agendada nao recebe envio automatico.
 */
export async function onlyActiveSpaces<T extends { organization_id: unknown }>(admin: SupabaseClient, rows: T[]): Promise<T[]> {
  const ids = [...new Set(rows.map((r) => String(r.organization_id)))];
  if (ids.length === 0) return rows;
  const { data, error } = await admin.from("organizations").select("id").in("id", ids).eq("status", "active");
  if (error) throw error;
  const active = new Set((data ?? []).map((o) => String(o.id)));
  return rows.filter((r) => active.has(String(r.organization_id)));
}
