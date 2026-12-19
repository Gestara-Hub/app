"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { byName, filterAtIndex, matchesCatalogFilter, putListItem } from "@/lib/list-cache";
import { queryKeys } from "@/lib/queryKeys";
import { packagesService } from "@/services/billing";
import type {
  CreateLessonPackage,
  Id,
  LessonPackage,
  LessonPackageFilter,
  SellPackage,
  StudentPackageFilter,
  UpdateLessonPackage,
} from "@gestarahub/contracts";

/**
 * Vender ou cancelar um pacote mexe no dinheiro (cobrancas, Financeiro,
 * pagamento online, Auditoria) e no saldo mostrado na chamada.
 */
function invalidatePackageMoney(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: queryKeys.packages.all });
  qc.invalidateQueries({ queryKey: queryKeys.billing.all });
  qc.invalidateQueries({ queryKey: queryKeys.finance.all });
  qc.invalidateQueries({ queryKey: queryKeys.onlinePayments.all });
  qc.invalidateQueries({ queryKey: queryKeys.audit.all });
  qc.invalidateQueries({ queryKey: queryKeys.classes.all });
  qc.invalidateQueries({ queryKey: queryKeys.clients.summaries });
  qc.invalidateQueries({ queryKey: queryKeys.clients.trials });
}

// --- Catalogo (Planos > Pacotes de aulas) -----------------------------------
/** O pacote devolvido entra direto nas listas guardadas; a conferencia vem em segundo plano (19/12/2026). */
function putPackage(qc: QueryClient, pkg: LessonPackage) {
  putListItem(qc, ["packages", "catalog"], pkg, {
    filterOf: filterAtIndex(2),
    matches: matchesCatalogFilter,
    compare: byName,
  });
  void qc.invalidateQueries({ queryKey: queryKeys.packages.all });
  void qc.invalidateQueries({ queryKey: queryKeys.audit.all });
}

export function useLessonPackages(filter?: LessonPackageFilter) {
  return useQuery({
    queryKey: queryKeys.packages.catalog(filter),
    queryFn: () => packagesService.listPackages(filter),
  });
}

export function useCreateLessonPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateLessonPackage) => packagesService.createPackage(payload),
    // Pisca o item salvo na lista (lib/record-highlight).
    meta: { highlight: true, backgroundRefetch: true },
    onSuccess: (pkg) => putPackage(qc, pkg),
  });
}

export function useUpdateLessonPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: Id; payload: UpdateLessonPackage }) =>
      packagesService.updatePackage(id, payload),
    // Pisca o item salvo na lista (lib/record-highlight).
    meta: { highlight: true, backgroundRefetch: true },
    onSuccess: (pkg) => putPackage(qc, pkg),
  });
}

// --- Pacotes dos alunos -----------------------------------------------------
export function useStudentPackages(filter?: StudentPackageFilter, enabled = true) {
  return useQuery({
    queryKey: queryKeys.packages.students(filter),
    queryFn: () => packagesService.listStudentPackages(filter),
    enabled,
  });
}

export function useSellPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: SellPackage) => packagesService.sellPackage(payload),
    onSuccess: () => invalidatePackageMoney(qc),
  });
}

export function useCancelStudentPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => packagesService.cancelStudentPackage(id),
    onSuccess: () => invalidatePackageMoney(qc),
  });
}
