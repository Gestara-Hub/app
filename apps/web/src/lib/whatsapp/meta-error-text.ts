/**
 * Motivo de falha do WhatsApp em portugues, curto e com o que fazer (doc
 * product/25, "Histórico de mensagens agrupado por aluno", 10/12/2026). O envio
 * grava o texto no registro; a tela relê o codigo dos registros antigos, que
 * guardaram o texto cru da Meta.
 */
const TEXT_BY_CODE: Record<number, string> = {
  190: "A conexão com o WhatsApp expirou. Conecte de novo em Comunicação.",
  131021: "O número do aluno é o mesmo do espaço.",
  131026: "O número não recebe mensagens pelo WhatsApp.",
  131037: "O nome do número ainda não foi aprovado pela Meta. Reenvie depois da aprovação.",
  131042: "A conta do WhatsApp do espaço está sem forma de pagamento na Meta. Cadastre o pagamento no Gerenciador do WhatsApp.",
  131047: "Fora da janela de 24 horas: esta mensagem precisa de um modelo aprovado no WhatsApp.",
  131049: "O WhatsApp não entregou para manter a qualidade das mensagens. Tente mais tarde.",
  131050: "O aluno parou de receber mensagens deste espaço pelo WhatsApp.",
  131056: "Muitas mensagens para este número em pouco tempo. Tente mais tarde.",
  132000: "As informações da mensagem não batem com o modelo aprovado no WhatsApp.",
  132001: "O modelo desta mensagem ainda não existe ou não foi aprovado no WhatsApp do espaço.",
  132015: "O modelo desta mensagem está pausado pelo WhatsApp.",
  132016: "O modelo desta mensagem foi desativado pelo WhatsApp.",
  141006: "A conta do WhatsApp do espaço está sem forma de pagamento na Meta. Cadastre o pagamento no Gerenciador do WhatsApp.",
};

/** Texto do motivo pelo codigo da Meta; codigo desconhecido leva o codigo e o texto original. */
export function metaReasonForCode(code: number | undefined, message?: string): string {
  if (code !== undefined && TEXT_BY_CODE[code]) return TEXT_BY_CODE[code];
  return code !== undefined
    ? `O WhatsApp recusou o envio (código ${code})${message ? `: ${message}` : ""}`
    : message || "Falha na entrega pelo WhatsApp.";
}

/**
 * Motivo gravado no registro, para a tela: troca o texto cru de um codigo que
 * agora tem traducao. `detail` traz o original quando ele muda (para suporte).
 */
export function messageFailureText(reason: string | undefined): { text: string; detail?: string } | null {
  if (!reason) return null;
  const match = /c[oó]digo (\d+)/i.exec(reason) ?? /#(\d{3,6})\b/.exec(reason);
  const code = match ? Number(match[1]) : undefined;
  if (code !== undefined && TEXT_BY_CODE[code] && reason !== TEXT_BY_CODE[code]) {
    return { text: TEXT_BY_CODE[code], detail: reason };
  }
  return { text: reason };
}

/** Codigo da Meta guardado no motivo da falha: "codigo N", "#N" ou o texto conhecido do codigo. */
export function metaCodeOfReason(reason: string | undefined): number | undefined {
  if (!reason) return undefined;
  const match = /c[oó]digo (\d+)/i.exec(reason) ?? /#(\d{3,6})\b/.exec(reason);
  if (match) return Number(match[1]);
  const known = Object.entries(TEXT_BY_CODE).find(([, text]) => text === reason);
  return known ? Number(known[0]) : undefined;
}

/**
 * Recusas da Meta que o envio pelo WhatsApp do aparelho resolve (10/12/2026):
 * problema do modelo, da janela de 24 horas, do nome, do pagamento ou da
 * conexao do espaco. Fora daqui: numero que nao recebe, aluno que pediu para
 * parar, limite de envio e o numero do proprio espaco (o assistido nao resolve
 * ou nao deve insistir).
 */
const ASSISTED_FALLBACK_CODES = new Set([190, 131037, 131042, 131047, 132000, 132001, 132015, 132016, 141006]);

export function assistedSendResolves(reason: string | undefined): boolean {
  const code = metaCodeOfReason(reason);
  return code !== undefined && ASSISTED_FALLBACK_CODES.has(code);
}
