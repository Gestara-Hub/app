/**
 * Link que abre o app ja com o Pix da mensalidade do plano (botao dos e-mails,
 * sino e avisos). O app busca a cobranca na hora: um e-mail antigo nunca leva a
 * uma cobranca errada (16/12/2026).
 */
export const PLAN_PAYMENT_PARAM = "pay";
export const PLAN_PAYMENT_VALUE = "plan";
/** So a query: abre por cima da tela atual. */
export const PLAN_PAYMENT_QUERY = `?${PLAN_PAYMENT_PARAM}=${PLAN_PAYMENT_VALUE}`;

/** Link completo, a partir do endereco do app (com ou sem barra no fim). */
export function planPaymentLinkUrl(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/dashboard${PLAN_PAYMENT_QUERY}`;
}
