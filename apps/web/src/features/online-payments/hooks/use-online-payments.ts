"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queryKeys";
import {
  onlinePaymentsService,
  type UpdateOnlinePaymentSettings,
} from "@/services/onlinePayments";
import {
  getNewSubaccountsEnabledAction,
  setupSubaccountAction,
  getSubaccountBalanceAction,
  requestSubaccountTransferAction,
  listSubaccountTransfersAction,
  listSubaccountReceiptsAction,
  getSubaccountOnboardingAction,
  replaceSubaccountApiKeyAction,
  type SetupSubaccountInput,
  type SubaccountReceiptsQuery,
} from "@/services/onlinePayments/actions";

/**
 * Grava a configuração do pagamento online (fica em
 * `organization.settings.onlinePayments`). Ligar/desligar muda o que as
 * Cobranças oferecem e o processamento do Pix Automático.
 */
export function useUpdateOnlinePaymentSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateOnlinePaymentSettings) =>
      onlinePaymentsService.updateSettings(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
      qc.invalidateQueries({ queryKey: queryKeys.onlinePayments.all });
      qc.invalidateQueries({ queryKey: queryKeys.billing.all });
      qc.invalidateQueries({ queryKey: queryKeys.finance.all });
      qc.invalidateQueries({ queryKey: queryKeys.audit.all });
    },
  });
}

/**
 * Ativa a subconta de recebimentos da academia no gateway ativo (Asaas, etc.).
 */
export function useSetupGatewaySubaccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SetupSubaccountInput) => {
      const res = await setupSubaccountAction(input);
      if (res.success) {
        onlinePaymentsService.syncSubaccountApproved({
          gatewayAccountId: res.accountId,
          gatewayWalletId: res.walletId,
          gatewayStatus:
            (res.status as "approved" | "pending" | "rejected") ?? "approved",
        });
      }
      return res;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
      qc.invalidateQueries({ queryKey: queryKeys.onlinePayments.all });
    },
  });
}

/**
 * Novas contas de recebimento liberadas pela plataforma (07/12/2026): pausadas
 * no painel admin ate o BaaS do Asaas. So decide se o "Ativar" fica disponivel.
 */
export function useNewSubaccountsEnabled() {
  return useQuery({
    queryKey: [...queryKeys.onlinePayments.all, "new-accounts-enabled"],
    queryFn: () => getNewSubaccountsEnabledAction(),
    staleTime: 5 * 60_000,
  });
}

/**
 * Analise da conta no Asaas e os documentos que faltam (cartao "Deixe sua conta
 * pronta", 25/11/2026). Le de novo ao voltar para a aba (a pessoa foi ao Asaas
 * enviar os documentos) e a cada 1 minuto no maximo.
 */
export function useSubaccountOnboarding(enabled: boolean) {
  return useQuery({
    queryKey: [...queryKeys.onlinePayments.all, "onboarding"],
    queryFn: async () => {
      const res = await getSubaccountOnboardingAction();
      if (!res.ok) throw res.error;
      return res.data;
    },
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

/**
 * Consulta o saldo financeiro da subconta. Recarrega pelo botao "Atualizar", ao
 * abrir de novo e ao voltar para a aba (a pessoa foi ao Asaas confirmar um saque).
 */
export function useSubaccountBalance(organizationId?: string) {
  return useQuery({
    queryKey: [...queryKeys.onlinePayments.all, "balance", organizationId],
    queryFn: () => getSubaccountBalanceAction(organizationId!),
    enabled: Boolean(organizationId),
    refetchOnWindowFocus: true,
  });
}

/**
 * Lista as transferências (saques) realizadas na subconta.
 */
export function useSubaccountTransfers(organizationId?: string) {
  return useQuery({
    queryKey: [...queryKeys.onlinePayments.all, "transfers", organizationId],
    queryFn: () => listSubaccountTransfersAction(organizationId!),
    enabled: Boolean(organizationId),
    // Volta do Asaas depois de confirmar o saque: o selo muda sem recarregar.
    refetchOnWindowFocus: true,
  });
}

/**
 * Lista os recebimentos online com detalhamento do split.
 */
export function useSubaccountReceipts(query: Omit<SubaccountReceiptsQuery, "organizationId"> & { organizationId?: string }) {
  return useQuery({
    queryKey: [...queryKeys.onlinePayments.all, "receipts", query],
    queryFn: () => listSubaccountReceiptsAction({ ...query, organizationId: query.organizationId! }),
    enabled: Boolean(query.organizationId),
    placeholderData: keepPreviousData,
  });
}

/**
 * Solicita uma transferência via Pix do saldo da subconta para a chave Pix do titular.
 */
export function useRequestSubaccountTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      organizationId: string;
      amountCents: number;
      pixKey: string;
      requestId: string;
    }) => requestSubaccountTransferAction(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.onlinePayments.all });
    },
  });
}

/**
 * Ultimo recurso com a chave da subconta sem valer (27/11/2026): o dono cola a
 * chave nova gerada no Asaas. O servidor confere que e da mesma conta.
 */
export function useReplaceSubaccountKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (apiKey: string) => {
      const result = await replaceSubaccountApiKeyAction(apiKey);
      if (!result.ok) throw new Error(result.message);
    },
    meta: { silentError: true },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
      qc.invalidateQueries({ queryKey: queryKeys.onlinePayments.all });
    },
  });
}
