import type { ZodError } from "zod";

/**
 * Erro de validacao de uma server action com o campo a que pertence (doc 07
 * §2.10): o formulario mostra a mensagem abaixo do campo e leva o foco ate ele.
 * Campo que a tela nao tem cai no aviso geral (`useActionForm`).
 */
export function validationFailure(error: ZodError, fallback: string): { error: string; field?: string } {
  const issue = error.issues[0];
  const head = issue?.path[0];
  return { error: issue?.message ?? fallback, field: head === undefined ? undefined : String(head) };
}
