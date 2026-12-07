import type { PlatformSwitchKey } from "@gestarahub/contracts";

/**
 * Textos das pausas da plataforma (07/12/2026, botoes de emergencia do painel
 * admin, doc technical/26 §22). Um lugar so: o aviso nas telas
 * (`PlatformPauseNotice`) e as mensagens de erro do servidor usam estes textos.
 * Sempre: o que parou, que e temporario, que volta sem a pessoa fazer nada e o
 * que fazer enquanto isso. Sem prometer minutos (a pausa pode durar mais).
 */
export interface PlatformPauseCopy {
  title: string;
  text: string;
}

export const PLATFORM_PAUSE_COPY: Record<PlatformSwitchKey, PlatformPauseCopy> = {
  "online_payments.new_accounts_enabled": {
    title: "Ativação pausada por pouco tempo",
    text: "Estamos melhorando a ativação das contas de recebimento. Ela volta em breve, sem você fazer nada. Até lá, registre os pagamentos à mão em Cobranças.",
  },
  "online_payments.charges_enabled": {
    title: "Pagamento online pausado por pouco tempo",
    text: "Pix e link novos não podem ser gerados agora. Volta em breve, sem você fazer nada. Enquanto isso, registre os pagamentos à mão.",
  },
  "online_payments.withdrawals_enabled": {
    title: "Saques e estornos pausados por pouco tempo",
    text: "Seu saldo está seguro e continua na sua conta. Os saques e estornos voltam em breve, sem você fazer nada.",
  },
  "whatsapp.official_sending_enabled": {
    title: "WhatsApp oficial pausado por pouco tempo",
    text: "As mensagens automáticas não estão saindo agora. Volta em breve, sem você fazer nada. Se for urgente, envie pelo seu WhatsApp.",
  },
  "events.public_signup_enabled": {
    title: "Inscrições pelo link pausadas por pouco tempo",
    text: "O link do evento volta em breve, sem você fazer nada. Até lá, inscreva os participantes por esta tela.",
  },
  "signup.new_spaces_enabled": {
    title: "Novos cadastros pausados por pouco tempo",
    text: "Volte em breve para criar seu espaço.",
  },
};

/** Mensagem de erro de uma acao recusada pela pausa (toast, resposta do servidor). */
export function platformPauseMessage(key: PlatformSwitchKey): string {
  const copy = PLATFORM_PAUSE_COPY[key];
  return `${copy.title}. ${copy.text}`;
}
