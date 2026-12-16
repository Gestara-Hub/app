"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Copy, ExternalLink, FlaskConical, Loader2 } from "lucide-react";
import type { Subscription } from "@gestarahub/contracts";
import { formatCents, formatDate } from "@gestarahub/core/format";
import { PixQrCode } from "@/components/shared/pix-qr-code";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePaymentPolling } from "@/hooks/use-payment-polling";
import { browserPaymentsTestMode } from "@/lib/payments-test-mode";
import { queryKeys } from "@/lib/queryKeys";
import { toast } from "@/lib/toast";
import { checkPlanRenewalPaymentAction, simulateAsaasSubscriptionPaymentAction } from "@/services/subscription/actions";
import { usePendingPlanPix } from "../hooks/use-pending-plan-pix";

/**
 * Pix da mensalidade do plano: QR, copia e cola e a fatura do parceiro. Confere
 * o pagamento enquanto esta aberto. Usado no cartao das Configuracoes e na
 * janela "Pagar agora".
 */
export function PlanPixPayment({
  subscription,
  showSummary = false,
  onPaid,
}: {
  subscription: Subscription;
  /** Valor e vencimento acima do QR (o cartao das Configuracoes ja mostra). */
  showSummary?: boolean;
  onPaid?: (paidUntil?: string) => void;
}) {
  const qc = useQueryClient();
  const { data: pix, isLoading, error } = usePendingPlanPix(subscription, true);
  const [copied, setCopied] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);

  const paid = (until?: string) => {
    qc.invalidateQueries({ queryKey: queryKeys.subscription.detail });
    qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
    qc.invalidateQueries({ queryKey: queryKeys.audit.all });
    if (onPaid) onPaid(until);
    else toast.success("Pagamento do plano confirmado.");
  };

  usePaymentPolling(async () => {
    if (!pix?.paymentId) return true;
    const res = await checkPlanRenewalPaymentAction(pix.paymentId);
    if (!res.isPaid) return false;
    paid(res.paidUntil);
    return true;
  }, Boolean(pix?.paymentId) && !isSimulating);

  const copy = async () => {
    if (!pix?.pixQrCode?.payload) return;
    try {
      await navigator.clipboard.writeText(pix.pixQrCode.payload);
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie.");
      return;
    }
    setCopied(true);
    toast.success("Código Pix copiado.");
    setTimeout(() => setCopied(false), 2500);
  };

  const simulate = async () => {
    if (!pix?.paymentId) return;
    setIsSimulating(true);
    try {
      const tier = subscription.revertedFrom?.tier ?? subscription.tier;
      const res = await simulateAsaasSubscriptionPaymentAction(
        pix.paymentId,
        tier as "pro" | "scale",
        subscription.revertedFrom?.interval ?? subscription.interval ?? "monthly",
        subscription.asaasSubscriptionId,
      );
      if (res.success) paid(res.subscription?.renewsOn);
      else toast.error(res.error || "Não foi possível confirmar o pagamento.");
    } catch {
      toast.error("Não foi possível confirmar o pagamento.");
    } finally {
      setIsSimulating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
        <Loader2 className="size-5 animate-spin text-primary" />
        <span>Carregando o Pix...</span>
      </div>
    );
  }

  const summary =
    showSummary && pix?.amountCents ? (
      <div className="text-center">
        <p className="text-2xl font-semibold tabular-nums">{formatCents(pix.amountCents)}</p>
        {pix.dueDate ? <p className="text-sm text-muted-foreground">Vencimento em {formatDate(pix.dueDate)}</p> : null}
      </div>
    ) : null;

  if (!pix?.pixQrCode?.payload) {
    return pix?.invoiceUrl ? (
      // Sem o QR: a fatura do parceiro (Pix ou cartao).
      <div className="space-y-4">
        {summary}
        <Button asChild variant="outline" className="w-full">
          <a href={pix.invoiceUrl} target="_blank" rel="noopener noreferrer">
            Abrir a fatura para pagar
          </a>
        </Button>
      </div>
    ) : (
      <p className="py-2 text-sm text-muted-foreground">
        {error instanceof Error ? error.message : "Não foi possível carregar o Pix agora."}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {summary}
      <div className={showSummary ? "flex flex-col items-center gap-4" : "flex flex-col items-center gap-4 rounded-xl border border-border/60 bg-background/80 p-3.5 sm:flex-row"}>
        <div className="size-40 shrink-0 rounded-lg border bg-white p-2.5 shadow-xs">
          <PixQrCode value={pix.pixQrCode.payload} />
        </div>
        <div className="w-full min-w-0 flex-1 space-y-2">
          <p className="text-xs leading-relaxed text-muted-foreground">No app do seu banco, escolha Pix e leia o QR Code ou cole o código:</p>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={pix.pixQrCode.payload}
              className="bg-muted/40 font-mono text-base text-foreground select-all md:text-xs"
              aria-label="Código Pix Copia e Cola"
            />
            <Button type="button" variant={showSummary ? "default" : "secondary"} onClick={() => void copy()} className="shrink-0">
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Copiado" : "Copiar código"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5" aria-hidden />
              Confirma sozinho ao pagar
            </span>
            {pix.invoiceUrl ? (
              <a href={pix.invoiceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                <ExternalLink className="size-3" aria-hidden />
                Ver fatura no Asaas
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {browserPaymentsTestMode() ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
            <FlaskConical className="size-3.5 shrink-0" aria-hidden />
            Ambiente de testes
          </span>
          <Button type="button" variant="outline" disabled={isSimulating} onClick={() => void simulate()}>
            {isSimulating ? "Confirmando..." : "Simular pagamento"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
