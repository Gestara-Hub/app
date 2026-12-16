import { PLAN_PAYMENT_PARAM, PLAN_PAYMENT_VALUE } from "@gestarahub/core/plan-payment-link";

/** Abre a janela do Pix do plano por cima da tela atual, sem perder os filtros do endereco. */
export function openPlanPayment(): void {
  const url = new URL(window.location.href);
  url.searchParams.set(PLAN_PAYMENT_PARAM, PLAN_PAYMENT_VALUE);
  window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/** Tira o pedido do endereco (fechar a janela, ou recarregar sem abrir de novo). */
export function clearPlanPayment(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete(PLAN_PAYMENT_PARAM);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}
