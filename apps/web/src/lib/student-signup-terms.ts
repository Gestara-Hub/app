/**
 * Textos do aceite do cadastro pelo link (doc product/34). O servidor guarda o
 * texto e a versao como prova; a pagina mostra o mesmo texto. Mudou o texto,
 * mude a versao.
 */
export const STUDENT_SIGNUP_TERMS = {
  version: "2026-12-26",
  text: "Li e aceito que o espaço use estes dados para o meu cadastro e a cobrança das aulas, conforme a Política de Privacidade.",
  guardianText:
    "Sou o responsável legal e autorizo o cadastro e o uso dos dados dos menores por este espaço, para as aulas e a cobrança, conforme a Política de Privacidade.",
  whatsapp: "Aceito receber avisos do espaço pelo WhatsApp, como lembretes de pagamento e de aula. Posso cancelar quando quiser.",
};

/** O texto do aceite que a pagina mostra e o servidor guarda, por quem vai fazer aula. */
export function studentSignupTermsText(who: "self" | "dependents" | "both"): string {
  if (who === "self") return STUDENT_SIGNUP_TERMS.text;
  if (who === "dependents") return STUDENT_SIGNUP_TERMS.guardianText;
  return `${STUDENT_SIGNUP_TERMS.text} ${STUDENT_SIGNUP_TERMS.guardianText}`;
}
