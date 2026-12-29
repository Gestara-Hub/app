"use server";

import type { ApiErrorField, PublicSatisfactionAnswerInput } from "@gestarahub/contracts";
import { isApiError } from "@gestarahub/contracts";
import { getClientIp } from "@/lib/security/rate-limit";
import { reportError, withErrorScope } from "@/lib/log";
import { submitPublicSatisfactionAnswer } from "@/services/server/satisfactionSurveyPage";

export type SatisfactionAnswerActionResult = { ok: true } | { ok: false; error: string; fields?: ApiErrorField[] };

/** Resposta da pesquisa (pagina publica, sem login; travas no servico). */
export async function submitSatisfactionAnswerAction(input: PublicSatisfactionAnswerInput): Promise<SatisfactionAnswerActionResult> {
  return withErrorScope(async () => {
    try {
      await submitPublicSatisfactionAnswer(input, { ip: await getClientIp() });
      return { ok: true };
    } catch (error) {
      if (isApiError(error)) return { ok: false, error: error.message, ...(error.fields ? { fields: error.fields } : {}) };
      const reference = await reportError("public.satisfaction-answer", error, { source: "server" });
      return { ok: false, error: `Não foi possível enviar a resposta. Tente de novo em instantes (código ${reference}).` };
    }
  });
}
