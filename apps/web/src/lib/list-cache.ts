import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { textIncludes } from "@/lib/text";

/**
 * Item salvo direto na lista guardada na tela (19/12/2026, doc 07 §2.11): nas
 * listas pequenas, o que o servidor devolveu ao salvar entra, muda ou sai na
 * hora, e a lista e conferida em segundo plano, sem carregamento na tela. A
 * gravacao usa `meta: { backgroundRefetch: true }` e nao devolve a promessa da
 * releitura no `onSuccess` (senao espera por ela). Lista que ainda nao foi lida
 * fica como esta (le ao abrir). Listas com paginacao (alunos, cobrancas) seguem
 * buscando de novo.
 */
export interface ListCacheOptions<T, F> {
  /** Filtro da lista, lido da chave da consulta (ex.: o 3o item de `["billing", "plans", filtro]`). */
  filterOf?: (queryKey: QueryKey) => F | undefined;
  /** O item aparece na lista com esse filtro? Nao aparece: sai dela. */
  matches?: (item: T, filter: F | undefined) => boolean;
  compare?: (a: T, b: T) => number;
}

/** Poe (ou troca) o item em toda lista guardada sob `prefix`, respeitando filtro e ordem. */
export function putListItem<T extends { id: string }, F = unknown>(
  qc: QueryClient,
  prefix: QueryKey,
  item: T,
  options: ListCacheOptions<T, F> = {},
): void {
  for (const [queryKey, data] of qc.getQueriesData<unknown>({ queryKey: prefix })) {
    if (!Array.isArray(data)) continue;
    const list = data as T[];
    const shows = options.matches ? options.matches(item, options.filterOf?.(queryKey)) : true;
    const has = list.some((x) => x?.id === item.id);
    if (!shows && !has) continue;
    let next = shows
      ? has
        ? list.map((x) => (x.id === item.id ? item : x))
        : [...list, item]
      : list.filter((x) => x.id !== item.id);
    if (shows && options.compare) next = [...next].sort(options.compare);
    qc.setQueryData(queryKey, next);
  }
}

/** Tira o item de toda lista guardada sob `prefix` que o tenha. */
export function removeListItem(qc: QueryClient, prefix: QueryKey, id: string): void {
  qc.setQueriesData<unknown>({ queryKey: prefix }, (data: unknown) =>
    Array.isArray(data) && data.some((x) => (x as { id?: unknown })?.id === id)
      ? data.filter((x) => (x as { id?: unknown })?.id !== id)
      : data,
  );
}

/** Item guardado em alguma lista sob `prefix` (para mudar so a situacao, por exemplo). */
export function findListItem<T extends { id: string }>(qc: QueryClient, prefix: QueryKey, id: string): T | undefined {
  for (const [, data] of qc.getQueriesData<unknown>({ queryKey: prefix })) {
    if (!Array.isArray(data)) continue;
    const found = (data as T[]).find((x) => x?.id === id);
    if (found) return found;
  }
  return undefined;
}

/** Filtro comum dos catalogos: busca pelo nome, situacao e (planos) periodo. */
export interface CatalogFilter {
  search?: string;
  status?: string;
  period?: string;
}

/** Terceiro item da chave (`["billing", "plans", filtro]`, `["packages", "catalog", filtro]`...). */
export const filterAtIndex =
  (index: number) =>
  (queryKey: QueryKey): CatalogFilter | undefined => {
    const value = queryKey[index];
    return value && typeof value === "object" ? (value as CatalogFilter) : undefined;
  };

export function matchesCatalogFilter(
  item: { name: string; status?: string; period?: string },
  filter: CatalogFilter | undefined,
): boolean {
  if (!filter) return true;
  if (filter.search && !textIncludes(item.name, filter.search)) return false;
  if (filter.status && item.status !== filter.status) return false;
  if (filter.period && item.period !== filter.period) return false;
  return true;
}

export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
