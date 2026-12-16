import type { UserProfile } from "@gestarahub/contracts";
import type { PlanNotice, PlanNoticeKind } from "@gestarahub/core/subscription-plan";
import { formatCents } from "@gestarahub/core/format";
import { graceEndsOn } from "@gestarahub/core/subscription-plan";

/** "13/11" de "2026-11-13". */
const ddmm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Quem ve os avisos do plano no app (o e-mail vai para os mesmos). */
export const seesPlanNotices = (profile: UserProfile) => profile === "owner" || profile === "manager";

/**
 * Avisos fixos no topo: a mensalidade esta para vencer, venceu ou o plano ja
 * caiu (16/12/2026; antes, so com o plano caindo). A assinatura encerrada fica
 * so no sino.
 */
export const isTopPlanNotice = (notice: PlanNotice) => notice.kind !== "closed";

/** Plano caindo ou ja no Gratis: urgencia, so no topo (o sino nao repete). */
const PINNED_KINDS: ReadonlySet<PlanNoticeKind> = new Set(["grace_ending", "reverted", "revert_reminder", "closing_soon"]);
export const isPinnedPlanNotice = (notice: PlanNotice) => PINNED_KINDS.has(notice.kind);

/** Modal, uma vez por renovacao: venceu ontem ou antes, plano a 2 dias de cair e de volta ao Gratis. */
export const isModalPlanNotice = (notice: PlanNotice, today: string) =>
  notice.kind === "grace_ending" || notice.kind === "reverted" || (notice.kind === "payment_pending" && today > notice.renewsOn);

export interface PlanNoticeCopy {
  /** Titulo curto (aviso fixo e assunto do e-mail). */
  title: string;
  /** Uma linha de explicacao. */
  text: string;
  /** Botao: pagar (com a cobranca em aberto) ou ver o plano. */
  action: string;
  tone: "info" | "warning" | "danger";
}

/**
 * Textos dos avisos da renovacao do plano (doc product/13 §6): os mesmos no
 * aviso fixo do topo, no sino e no e-mail ao dono e ao gerente.
 */
export function planNoticeCopy(notice: PlanNotice, planName: string, amountCents?: number): PlanNoticeCopy {
  const amount = amountCents ? formatCents(amountCents) : null;
  const renewal = `a renovação de ${ddmm(notice.renewsOn)}${amount ? ` (${amount})` : ""}`;
  switch (notice.kind) {
    case "renews_soon":
      return {
        title: `Seu plano renova em ${ddmm(notice.renewsOn)}`,
        text: amount
          ? `Pague ${amount} do Plano ${planName} até ${ddmm(notice.renewsOn)} para seguir sem pausa.`
          : `Pague o Pix do Plano ${planName} até o dia para seguir sem pausa.`,
        action: "Pagar agora",
        tone: "info",
      };
    case "payment_pending":
      return {
        title: "Pagamento do plano pendente",
        text: `Pague ${renewal}. O Plano ${planName} segue funcionando até ${ddmm(graceEndsOn(notice.renewsOn))}.`,
        action: "Pagar agora",
        tone: "warning",
      };
    case "grace_ending":
      return {
        title: `Faltam ${notice.daysLeft} ${notice.daysLeft === 1 ? "dia" : "dias"} para o plano voltar ao Grátis`,
        text: `Pague ${renewal} para manter o Plano ${planName}.`,
        action: "Pagar agora",
        tone: "danger",
      };
    case "reverted":
      return {
        title: "Seu plano voltou ao Grátis",
        text: `Pague ${renewal} até ${ddmm(notice.closesOn ?? notice.renewsOn)} para religar o Plano ${planName}. Depois, a assinatura é encerrada e você assina de novo quando quiser.`,
        action: "Pagar agora",
        tone: "danger",
      };
    case "revert_reminder":
      return {
        title: `A assinatura do plano será encerrada em ${ddmm(notice.closesOn ?? notice.renewsOn)}`,
        text: `Pague ${renewal} até lá para religar o Plano ${planName}. Os dados continuam guardados.`,
        action: "Pagar agora",
        tone: "danger",
      };
    case "closing_soon":
      return {
        title:
          notice.daysLeft === 0
            ? "A assinatura do plano é encerrada hoje"
            : `Faltam ${notice.daysLeft} ${notice.daysLeft === 1 ? "dia" : "dias"} para encerrar a assinatura`,
        text: `Pague ${renewal} para manter o Plano ${planName}. Depois, dá para assinar de novo quando quiser.`,
        action: "Pagar agora",
        tone: "danger",
      };
    case "closed":
      return {
        title: "A assinatura do plano foi encerrada",
        text: "Os dados continuam guardados. Assine de novo quando quiser.",
        action: "Ver os planos",
        tone: "warning",
      };
  }
}
