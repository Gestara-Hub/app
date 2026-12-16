"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { PLAN_PAYMENT_PARAM, PLAN_PAYMENT_VALUE } from "@gestarahub/core/plan-payment-link";
import { useCan } from "@/features/auth";
import { toast } from "@/lib/toast";
import { clearPlanPayment } from "../plan-payment-link";

// Sob demanda: a janela so baixa quando alguem vai pagar.
const PlanPaymentDialog = dynamic(() => import("./plan-payment-dialog").then((m) => m.PlanPaymentDialog), { ssr: false });

/**
 * Janela do Pix da mensalidade, montada uma vez no layout do app (16/12/2026):
 * abre com `?pay=plan` em qualquer tela (aviso do topo, sino, modal e e-mail).
 */
export function PlanPaymentHost() {
  const asked = useSearchParams().get(PLAN_PAYMENT_PARAM) === PLAN_PAYMENT_VALUE;
  const canPay = useCan()("subscription:manage");

  useEffect(() => {
    if (!asked || canPay) return;
    toast.info("Só o dono do espaço paga o plano.");
    clearPlanPayment();
  }, [asked, canPay]);

  return asked && canPay ? <PlanPaymentDialog onClose={clearPlanPayment} /> : null;
}
