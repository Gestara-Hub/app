import "server-only";
import { clampPage, likePattern, normalizeSearch } from "../filter-input";
import { sql } from "./db";
import { macroColumns, type Macro, type MacroKind } from "./support";

/** Tamanho da página das respostas prontas (lista curta: 50 por página). */
export const MACRO_PAGE_SIZE = 50;

/** Textos prontos com busca no título, no assunto e no texto (já normalizada) e total; paginados de 50 em 50. Padrões primeiro. */
export async function searchMacros(query: { q?: string; page?: number; kind?: MacroKind }): Promise<{ rows: Macro[]; total: number; page: number }> {
  const pattern = likePattern(normalizeSearch(query.q));
  const kind = query.kind ?? null;
  const where = sql()`(${kind}::text is null or kind = ${kind}::text)
    and (${pattern}::text is null or title ilike ${pattern}::text escape '\\' or body ilike ${pattern}::text escape '\\'
         or subject ilike ${pattern}::text escape '\\')`;
  const [{ total }] = await sql()<{ total: number }[]>`select count(*)::int as total from platform.support_macros where ${where}`;
  const page = clampPage(query.page ?? 1, total, MACRO_PAGE_SIZE);
  const rows = await sql()<Macro[]>`
    select ${macroColumns()} from platform.support_macros where ${where} order by is_default desc, title, id
     limit ${MACRO_PAGE_SIZE} offset ${(page - 1) * MACRO_PAGE_SIZE}`;
  return { rows, total, page };
}
