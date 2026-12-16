import "server-only";
import postgres from "postgres";
import { getEnv } from "./env";
import { gateQueries } from "./query-gate";

/**
 * Conexao direta de Postgres com o papel `platform_app` (doc technical/26,
 * secao 4): le o `public` so onde ha politica para ele e escreve so no schema
 * `platform`. Nunca usa a chave `service_role`. Um pool por processo.
 */
const globalForDb = globalThis as unknown as { __platformSql?: postgres.Sql };

/** Consultas ao mesmo tempo; as outras esperam a vez (ver `query-gate.ts`). */
const MAX_QUERIES = 6;
const MAX_CONNECTIONS = 10;

export function sql(): postgres.Sql {
  if (!globalForDb.__platformSql) {
    const base = postgres(getEnv().PLATFORM_DATABASE_URL, {
      max: MAX_CONNECTIONS,
      idle_timeout: 20,
      // O pooler do Supabase em modo transacao nao aceita comandos preparados.
      prepare: false,
      onnotice: () => {},
    });
    globalForDb.__platformSql = gateQueries(base, MAX_QUERIES);
  }
  return globalForDb.__platformSql;
}
