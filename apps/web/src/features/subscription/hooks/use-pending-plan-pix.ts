"use client";

import { useQuery } from "@tanstack/react-query";
import type { Subscription } from "@gestarahub/contracts";
import { queryKeys } from "@/lib/queryKeys";
import { getPendingSubscriptionPixAction, type SubscriptionPendingPixResult } from "@/services/subscription/actions";

/** Cobranca da mensalidade em aberto, com o Pix. O servidor confere no Asaas qual e a mais antiga. */
export function usePendingPlanPix(subscription: Subscription | undefined, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.subscription.pendingPix(subscription?.renewsOn),
    queryFn: async (): Promise<SubscriptionPendingPixResult> => {
      const res = await getPendingSubscriptionPixAction();
      if (!res.ok) throw new Error(res.error || "Não foi possível carregar os dados do Pix.");
      return res;
    },
    enabled,
    staleTime: 60_000,
  });
}
