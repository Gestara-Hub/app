import type { BalanceBlock, BalanceBlockReason, CommercialInfoExpiration } from "@gestarahub/contracts";
import { formatCents } from "@gestarahub/core/format";

/**
 * Textos da confirmacao anual dos dados da conta de recebimento e do saldo
 * bloqueado (19/12/2026): os mesmos no sino, na tela e no e-mail.
 */

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export interface AccountNoticeCopy {
  title: string;
  text: string;
  action: string;
  href: string;
}

export function commercialInfoCopy(expiration: CommercialInfoExpiration): AccountNoticeCopy {
  return expiration.expired
    ? {
        title: "Pix e link de pagamento parados",
        text: "Os dados da sua conta de recebimento venceram. Confirme para voltar a receber online.",
        action: "Confirmar dados",
        href: "/online-payments",
      }
    : {
        title: "Confirme os dados da conta de recebimento",
        text: `Confirme até ${ddmm(expiration.scheduledDate)} para o Pix e o link de pagamento seguirem funcionando.`,
        action: "Confirmar dados",
        href: "/online-payments",
      };
}

const REASON: Record<BalanceBlockReason, string> = {
  pix_dispute: "por uma contestação de Pix feita por quem pagou",
  judicial: "por ordem judicial",
  administrative: "pelo parceiro de pagamentos",
  receivables: "por um contrato de antecipação de recebíveis",
  other: "pelo parceiro de pagamentos",
};

export function balanceBlockCopy(block: BalanceBlock): AccountNoticeCopy {
  return {
    title: "Valor bloqueado no saldo",
    text: `${formatCents(block.amountCents)} ficou bloqueado ${REASON[block.reason]}. Não dá para sacar esse valor até liberar.`,
    action: "Ver recebimentos",
    href: "/online-payments",
  };
}

export function balanceUnblockedCopy(amountCents: number): AccountNoticeCopy {
  return {
    title: "Valor liberado no saldo",
    text: `${formatCents(amountCents)} que estava bloqueado voltou para o seu saldo.`,
    action: "Ver recebimentos",
    href: "/online-payments",
  };
}
