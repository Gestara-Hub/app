"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { filterAtIndex, findListItem, matchesCatalogFilter, putListItem } from "@/lib/list-cache";
import { queryKeys } from "@/lib/queryKeys";
import { categoriesService } from "@/services/catalog/categoriesService";
import type {
  Category,
  CategoryFilter,
  CreateCategory,
  Id,
  UpdateCategory,
} from "@gestarahub/contracts";

export function useCategories(filter?: CategoryFilter) {
  return useQuery({
    queryKey: queryKeys.categories.list(filter),
    queryFn: () => categoriesService.list(filter),
  });
}

/**
 * A modalidade devolvida entra direto nas listas guardadas (19/12/2026, doc 07
 * §2.11), na ordem da tela (posicao e nome); a conferencia vem em segundo plano.
 */
function putCategory(qc: QueryClient, category: Category) {
  putListItem(qc, queryKeys.categories.all, category, {
    filterOf: filterAtIndex(2),
    matches: matchesCatalogFilter,
    compare: (a, b) => a.position - b.position || a.name.localeCompare(b.name, "pt-BR"),
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCategory) => categoriesService.create(payload),
    // Pisca o item salvo na lista (lib/record-highlight).
    meta: { highlight: true, backgroundRefetch: true },
    onSuccess: (category) => {
      putCategory(qc, category);
      void qc.invalidateQueries({ queryKey: queryKeys.categories.all });
    },
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: Id; payload: UpdateCategory }) =>
      categoriesService.update(id, payload),
    // Pisca o item salvo na lista (lib/record-highlight).
    meta: { highlight: true, backgroundRefetch: true },
    onSuccess: (category) => {
      putCategory(qc, category);
      void qc.invalidateQueries({ queryKey: queryKeys.categories.all });
      // Pode fechar a revisao das modalidades do setup (passo do onboarding).
      qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
    },
  });
}

export function useInactivateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => categoriesService.remove(id),
    meta: { backgroundRefetch: true },
    onSuccess: (_data, id) => {
      const current = findListItem<Category>(qc, queryKeys.categories.all, id);
      if (current) putCategory(qc, { ...current, status: "inactive" });
      void qc.invalidateQueries({ queryKey: queryKeys.categories.all });
    },
  });
}
