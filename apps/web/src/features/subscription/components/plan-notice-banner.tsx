"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AlertTriangle, CalendarClock, X } from "lucide-react";
import { todayISO } from "@gestarahub/core/date";
import { planNoticeFor } from "@gestarahub/core/subscription-plan";
import { Button } from "@/components/ui/button";
import { useCan, useCurrentUser } from "@/features/auth";
import { useSubscription } from "@/features/settings";
import { subscriptionTierLabel } from "@/lib/labels";
import { isTopPlanNotice, planNoticeCopy, seesPlanNotices } from "@/lib/plan-notice-copy";
import { useIsClient } from "@/lib/use-is-client";
import { cn } from "@/lib/utils";
import { openPlanPayment } from "../plan-payment-link";

const TONE = {
  info: "border-sky-500/30 bg-sky-500/10",
  warning: "border-amber-500/30 bg-amber-500/10",
  danger: "border-destructive/30 bg-destructive/10",
} as const;

/** Fechado hoje, neste aparelho: volta amanha (so o aviso de antes do vencimento). */
const CLOSED_KEY = "gestarahub:plan-notice-closed";

function readClosed(): string | null {
  try {
    return window.localStorage.getItem(CLOSED_KEY);
  } catch {
    return null;
  }
}

/**
 * Aviso da mensalidade do plano no topo do app, para dono e gerente (doc
 * product/13 §6): 3 dias antes (da para fechar ate o dia seguinte), no
 * vencimento, com o plano para cair e de volta ao Gratis (estes nao fecham).
 * "Pagar agora" abre o Pix na propria tela. Os mesmos textos do e-mail
 * (`lib/plan-notice-copy`).
 */
export function PlanNoticeBanner() {
  // O dia sai do fuso do espaco no navegador: so depois de montar.
  const isClient = useIsClient();
  const user = useCurrentUser();
  return isClient && seesPlanNotices(user.profile) ? <PlanNotice /> : null;
}

function PlanNotice() {
  const canPay = useCan()("subscription:manage");
  const { data: subscription } = useSubscription();
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const [closed, setClosed] = useState(readClosed);

  const today = todayISO();
  const notice = planNoticeFor(subscription, today);
  if (!notice || !subscription || !isTopPlanNotice(notice)) return null;
  // A aba do plano ja mostra a fatura com o Pix; de volta ao Gratis, so o aviso mostra.
  if (canPay && pathname === "/settings" && tab === "plano" && subscription.tier !== "free") return null;
  const closable = notice.kind === "renews_soon";
  const closedKey = `${subscription.asaasSubscriptionId ?? ""}:${today}`;
  if (closable && closed === closedKey) return null;

  const tier = subscription.revertedFrom?.tier ?? subscription.tier;
  const copy = planNoticeCopy(notice, subscriptionTierLabel(tier), subscription.pendingPayment?.amountCents ?? subscription.priceCents);
  const close = () => {
    setClosed(closedKey);
    try {
      window.localStorage.setItem(CLOSED_KEY, closedKey);
    } catch {
      // Sem armazenamento: fecha so nesta visita.
    }
  };

  // Mesma largura do conteudo da pagina (max-w-7xl e o recuo dele), como os avisos do inicio.
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-3 md:px-6 print:hidden">
    <div role="status" className={cn("flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between", TONE[copy.tone])}>
      <div className="flex min-w-0 items-start gap-2">
        {copy.tone === "info" ? (
          <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
        ) : (
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold break-words">{copy.title}</p>
          <p className="text-xs text-muted-foreground break-words">{copy.text}</p>
        </div>
      </div>
      {canPay || closable ? (
        <div className="flex shrink-0 items-center gap-2">
          {canPay ? (
            <Button type="button" className="flex-1 sm:flex-none" onClick={openPlanPayment}>
              {copy.action}
            </Button>
          ) : null}
          {closable ? (
            <Button type="button" variant="ghost" size="icon" aria-label="Fechar até amanhã" title="Fechar até amanhã" onClick={close}>
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
    </div>
  );
}
