"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SubscriptionInterval } from "@gestarahub/contracts";
import { queryKeys } from "@/lib/queryKeys";
import { subscriptionService } from "@/services/subscription/subscriptionService";
import { getPendingCheckoutPixAction, type CreateSubscriptionInput } from "@/services/subscription/actions";

/**
 * Pix do checkout gerado e ainda nao pago (27/11/2026): o checkout reabre o QR
 * em vez de criar outra assinatura. Sempre a situacao de agora (sem cache).
 */
export function usePendingCheckoutPix(enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.subscription.pendingCheckout,
    queryFn: async () => {
      const res = await getPendingCheckoutPixAction();
      // Pago com a tela fechada: o servidor ja ligou o plano.
      if (res.pending && res.paid) {
        qc.invalidateQueries({ queryKey: queryKeys.subscription.detail });
        qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
      }
      return res;
    },
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useSubscriptionCheckout() {
  const qc = useQueryClient();

  const invalidateSubscription = () => {
    qc.invalidateQueries({ queryKey: queryKeys.subscription.detail });
    qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
    qc.invalidateQueries({ queryKey: queryKeys.audit.all });
  };

  const createSession = useMutation({
    mutationFn: (input: Omit<CreateSubscriptionInput, "organizationId">) =>
      subscriptionService.createCheckoutSession(input),
    onSuccess: (res) => {
      if (res.success && res.status === "active") {
        invalidateSubscription();
      }
    },
  });

  const simulatePayment = useMutation({
    mutationFn: ({
      paymentId,
      tier,
      interval,
      subscriptionId,
    }: {
      paymentId: string;
      tier: "pro" | "scale";
      interval: SubscriptionInterval;
      subscriptionId?: string;
    }) =>
      subscriptionService.simulatePayment(
        paymentId,
        tier,
        interval,
        subscriptionId,
      ),
    onSuccess: (res) => {
      if (res.success) {
        invalidateSubscription();
      }
    },
  });

  // Pago: o servidor ja ativou o plano; a tela le de novo.
  const checkStatus = async (paymentId: string) => {
    const res = await subscriptionService.checkPaymentStatus(paymentId);
    if (res.isPaid) invalidateSubscription();
    return res;
  };

  return {
    createSession,
    simulatePayment,
    checkStatus,
    invalidateSubscription,
  };
}
