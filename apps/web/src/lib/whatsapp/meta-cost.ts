/**
 * Quem paga o WhatsApp automatico (17/11/2026, doc technical/07 §1.5): a conta
 * do WhatsApp conectada e do espaco, na Meta, e a Meta cobra cada mensagem
 * automatica na forma de pagamento dessa conta. O GestaraHub so automatiza o
 * envio pelos modelos aprovados. Textos num lugar so, para planos, checkout,
 * Comunicacao e ajuda dizerem o mesmo.
 */

import { META_BILLING_HUB_URL, platformTextDef } from "@gestarahub/contracts";

/**
 * Central de cobranca da Meta, sem a conta do espaco (antes de conectar). Com o
 * numero conectado, o link ja com a conta vem em `metaHealth.billingUrl`.
 */
export const META_BILLING_URL = META_BILLING_HUB_URL;

/** Frase curta para listas de recursos do plano. */
export const META_COST_SHORT = "Mensagens automáticas pagas por você, direto à Meta";

/**
 * Explicacao completa, em itens curtos. `freeReplies`: cota de respostas gratis
 * da Meta, editavel no painel admin (`whatsapp.meta_free_replies`, 10/12/2026).
 */
export function metaCostPoints(freeReplies: number = DEFAULT_META_FREE_REPLIES): readonly string[] {
  return [
    ...META_COST_POINTS.slice(0, 4),
    freeReplies > 0
      ? `Responder quem escreveu para você nas últimas 24 horas é grátis, até ${freeReplies.toLocaleString("pt-BR")} respostas por mês.`
      : "Responder quem escreveu para você nas últimas 24 horas é grátis.",
    ...META_COST_POINTS.slice(5),
  ];
}

export const DEFAULT_META_FREE_REPLIES = Number(platformTextDef("whatsapp.meta_free_replies").defaultValue);

/** Itens com a cota padrao (use `metaCostPoints` para a cota do painel). */
export const META_COST_POINTS: readonly string[] = [
  "A conta do WhatsApp conectada é sua, na Meta.",
  "A Meta cobra cada mensagem automática no cartão dessa conta.",
  "O GestaraHub não cobra pelas mensagens: só automatiza o envio.",
  "Mensagem automática usa modelo aprovado pela Meta: é o único jeito de escrever para quem não falou com você antes.",
  "Responder quem escreveu para você nas últimas 24 horas é grátis, até 1.000 respostas por mês.",
  "Sem cartão na Meta, as mensagens automáticas não saem.",
];
