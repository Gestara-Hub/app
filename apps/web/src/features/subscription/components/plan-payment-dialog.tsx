"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { formatDate } from "@gestarahub/core/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubscription } from "@/features/settings";
import { subscriptionTierLabel } from "@/lib/labels";
import { PlanPixPayment } from "./plan-pix-payment";

/** "Pagar agora": valor, vencimento e Pix da mensalidade; confirma sozinha quando o pagamento cai. */
export function PlanPaymentDialog({ onClose }: { onClose: () => void }) {
  const { data: subscription } = useSubscription();
  const [paid, setPaid] = useState<{ until?: string } | null>(null);
  const tier = subscription?.revertedFrom?.tier ?? subscription?.tier;

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-14">
          <DialogTitle>{paid ? "Pagamento confirmado" : "Pagar o plano"}</DialogTitle>
          <DialogDescription>{tier && tier !== "free" ? `Plano ${subscriptionTierLabel(tier)}` : "Plano GestaraHub"}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {paid ? (
            <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle2 className="size-10 text-emerald-600 dark:text-emerald-400" aria-hidden />
              <p className="text-sm">{paid.until ? `Seu plano está pago até ${formatDate(paid.until)}.` : "Recebemos o seu pagamento."}</p>
              <Button type="button" onClick={onClose}>
                Fechar
              </Button>
            </div>
          ) : subscription ? (
            <PlanPixPayment subscription={subscription} showSummary onPaid={(until) => setPaid({ until })} />
          ) : (
            <Skeleton className="h-64 w-full" />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
