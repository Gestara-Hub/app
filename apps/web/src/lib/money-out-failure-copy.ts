import type { MoneyOutFailure } from "@gestarahub/contracts";
import { formatCents } from "@gestarahub/core/format";

/** Quanto tempo o aviso fica no sino (depois segue na Auditoria). */
export const MONEY_OUT_FAILURE_DAYS = 7;

/** Textos do saque que falhou e do estorno negado: os mesmos no sino e no e-mail. */
export function moneyOutFailureCopy(failure: MoneyOutFailure): { title: string; text: string; action: string; href: string } {
  const amount = formatCents(failure.amountCents);
  if (failure.kind === "withdrawal") {
    return {
      title: failure.blocked ? "Saque bloqueado" : "Saque não concluído",
      text: failure.blocked
        ? `O parceiro de pagamentos bloqueou o saque de ${amount}. Fale com a gente se precisar de ajuda.`
        : `O saque de ${amount} não saiu e o valor volta para o seu saldo. Confira a chave Pix e peça de novo.`,
      action: "Ver recebimentos",
      href: "/online-payments",
    };
  }
  return {
    title: "Estorno negado",
    text: failure.chargeHandled
      ? `O parceiro negou o estorno de ${amount}. O dinheiro continua na sua conta de recebimento: combine a devolução com o aluno e confira a cobrança.`
      : `O parceiro negou o estorno de ${amount}. O dinheiro continua na sua conta de recebimento e a cobrança segue paga. Você pode pedir de novo.`,
    action: "Ver cobranças",
    href: "/classes/billing?status=all",
  };
}
