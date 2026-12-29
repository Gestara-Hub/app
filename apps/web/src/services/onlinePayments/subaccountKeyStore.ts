import type { SupabaseClient } from "@supabase/supabase-js";
import { logError } from "@/lib/log";

/**
 * Chave de API da subconta de cada espaco (28/12/2026, migracao 143, doc
 * product/19 "Chave de API da subconta"). So do servidor, e o unico lugar do
 * app que le ou troca a chave. A chave fica no Vault; na etapa 1 a coluna
 * `organizations.gateway_api_key` ainda e gravada (um gatilho copia para o
 * Vault) e serve de reserva se o Vault falhar. O valor nunca vai para log.
 */

interface KeyRow {
  organization_id: string;
  api_key: string | null;
  source: "vault" | "column" | "mismatch";
}

/** Chaves dos espacos informados, numa consulta so. Quem nao tem chave fica de fora. */
export async function readSubaccountKeys(admin: SupabaseClient, organizationIds: string[]): Promise<Map<string, string>> {
  const keys = new Map<string, string>();
  if (organizationIds.length === 0) return keys;

  const { data, error } = await admin.rpc("gateway_api_keys_get", { p_organization_ids: organizationIds });
  if (!error) {
    for (const row of (data ?? []) as KeyRow[]) {
      if (!row.api_key) continue;
      keys.set(String(row.organization_id), row.api_key);
      if (row.source !== "vault") {
        logError("[subaccountKeyStore] Chave da subconta fora do cofre; usada a coluna de reserva:", {
          organizationId: row.organization_id,
          source: row.source,
        });
      }
    }
    return keys;
  }

  logError("[subaccountKeyStore] Cofre indisponível; chave da subconta lida da coluna de reserva:", error);
  const { data: rows, error: columnError } = await admin
    .from("organizations")
    .select("id, gateway_api_key")
    .in("id", organizationIds);
  if (columnError) logError("[subaccountKeyStore] Chave da subconta não lida:", columnError);
  for (const row of rows ?? []) {
    if (row.gateway_api_key) keys.set(String(row.id), String(row.gateway_api_key));
  }
  return keys;
}

/** Chave de um espaco, como foi gravada (as de demonstracao comecam com "mock_"), ou null. */
export async function readSubaccountKey(admin: SupabaseClient, organizationId: string): Promise<string | null> {
  return (await readSubaccountKeys(admin, [organizationId])).get(organizationId) ?? null;
}

/** Troca a chave do espaco. O gatilho da migracao 143 copia para o Vault na mesma gravacao. */
export async function saveSubaccountKey(admin: SupabaseClient, organizationId: string, apiKey: string): Promise<void> {
  await admin.from("organizations").update({ gateway_api_key: apiKey }).eq("id", organizationId).throwOnError();
}
