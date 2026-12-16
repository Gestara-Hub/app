"use client";

import { useState } from "react";
import { AlertTriangle, CalendarClock, ChevronDown, ChevronUp, QrCode, Receipt } from "lucide-react";
import type { Subscription } from "@gestarahub/contracts";
import { formatCents, formatDate } from "@gestarahub/core/format";
import { todayISO } from "@gestarahub/core/date";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { isPlanDebitedAutomatically, planNoticeFor } from "@gestarahub/core/subscription-plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { subscriptionTierLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { usePendingPlanPix } from "../hooks/use-pending-plan-pix";
import { PlanPixPayment } from "./plan-pix-payment";

/** Dias antes do vencimento em que a fatura passa a pedir o pagamento. */
const DUE_SOON_DAYS = 5;

export function PendingSubscriptionInvoiceCard({
  subscription,
}: {
  subscription: Subscription | undefined;
}) {
  const isPro = subscription && subscription.tier !== "free";

  const today = todayISO();
  const notice = planNoticeFor(subscription, today);
  const isPastDue = subscription?.status === "past_due";
  // O Asaas gera a proxima cobranca logo depois do pagamento: so vira "aguardando
  // pagamento" nos ultimos dias (19/11/2026: com 28 dias de folga o cartao laranja
  // parecia atraso). Antes disso, so "Pagar antecipado", para quem quiser.
  const dueDate = subscription?.pendingPayment?.dueDate ?? subscription?.renewsOn;
  const daysToDue = dueDate ? differenceInCalendarDays(parseISO(dueDate), parseISO(today)) : null;
  const pendingDueSoon = Boolean(subscription?.pendingPayment) && daysToDue !== null && daysToDue <= DUE_SOON_DAYS;
  const debited = subscription ? isPlanDebitedAutomatically(subscription) : false;
  const hasPendingInvoice = isPastDue || Boolean(notice) || (pendingDueSoon && !debited);
  const hasPendingPayment = hasPendingInvoice;

  const isUrgent = isPastDue || notice?.kind === "grace_ending" || notice?.kind === "reverted";
  const isDueSoon = notice?.kind === "renews_soon" || notice?.kind === "payment_pending";

  const [isExpanded, setIsExpanded] = useState(hasPendingInvoice);
  const { data: pixData } = usePendingPlanPix(subscription, isExpanded && Boolean(isPro));

  if (!isPro || subscription.courtesyUntil) return null;

  // Cartao ou Pix Automatico em dia: cobrado sozinho, nada a pagar aqui.
  if (debited && !hasPendingInvoice) {
    return dueDate ? (
      <p className="flex items-center gap-2 rounded-lg border p-3 text-xs text-muted-foreground">
        <CalendarClock className="size-4 shrink-0" aria-hidden />
        <span>
          Próxima fatura em {formatDate(dueDate)}:{" "}
          {subscription.paymentMethod === "credit_card"
            ? "cobrada no cartão automaticamente."
            : "debitada pelo Pix Automático."}
        </span>
      </p>
    ) : null;
  }

  const planName = subscriptionTierLabel(subscription.tier);
  const intervalName = subscription.interval === "yearly" ? "Anual" : "Mensal";
  const dueDateFormatted = pixData?.dueDate
    ? formatDate(pixData.dueDate)
    : subscription.renewsOn
      ? formatDate(subscription.renewsOn)
      : null;
  const amountFormatted = pixData?.amountCents
    ? formatCents(pixData.amountCents)
    : subscription.priceCents
      ? formatCents(subscription.priceCents)
      : "R$ 79,90";

  return (
    <div
      className={cn(
        "rounded-xl border p-4 transition-all",
        isUrgent
          ? "border-destructive/40 bg-destructive/5"
          : isDueSoon || hasPendingPayment
            ? "border-amber-500/40 bg-amber-500/5"
            : "border-border/70 bg-muted/20",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border",
              isUrgent
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : isDueSoon || hasPendingPayment
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-border bg-background text-foreground",
            )}
          >
            {isUrgent ? (
              <AlertTriangle className="size-4.5" />
            ) : hasPendingInvoice ? (
              <Receipt className="size-4.5" />
            ) : (
              <CalendarClock className="size-4.5" />
            )}
          </div>

          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                {hasPendingInvoice ? "Fatura de renovação do plano" : "Próxima fatura do plano"}
              </h3>
              <Badge
                variant={isUrgent ? "destructive" : isDueSoon || hasPendingPayment ? "default" : "secondary"}
                className={cn(
                  "text-[10px] uppercase font-semibold",
                  !isUrgent && (isDueSoon || hasPendingPayment) && "bg-amber-600 text-white hover:bg-amber-600",
                )}
              >
                {isPastDue
                  ? "Vencida"
                  : isDueSoon || hasPendingPayment
                    ? "Aguardando Pagamento"
                    : "Em Dia"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Plano {planName} ({intervalName}) · <strong className="text-foreground">{amountFormatted}</strong>
              {dueDateFormatted ? <> · Vence em {dueDateFormatted}</> : null}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant={isExpanded || !hasPendingInvoice ? "outline" : "default"}
          onClick={() => setIsExpanded(!isExpanded)}
          className="shrink-0"
        >
          <QrCode className="size-3.5" />
          <span>{isExpanded ? "Ocultar Pix" : hasPendingInvoice ? "Ver QR Code Pix" : "Pagar antecipado"}</span>
          {isExpanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
        </Button>
      </div>

      {isExpanded ? (
        <div className="mt-4 pt-4 border-t border-border/50 space-y-4 animate-in fade-in-50 duration-200">
          <PlanPixPayment subscription={subscription} />
        </div>
      ) : null}
    </div>
  );
}
