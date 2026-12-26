"use server";

import { headers } from "next/headers";
import type { ApiErrorField, PublicStudentSignupInput, PublicStudentSignupResult } from "@gestarahub/contracts";
import { isApiError } from "@gestarahub/contracts";
import { getClientIp } from "@/lib/security/rate-limit";
import { reportError, withErrorScope } from "@/lib/log";
import { submitPublicStudentSignup } from "@/services/server/studentSignupLink";

export type StudentSignupActionResult =
  | { ok: true; result: PublicStudentSignupResult }
  | { ok: false; error: string; fields?: ApiErrorField[] };

/** Cadastro pelo link (pagina publica, sem login; travas no servico). */
export async function submitStudentSignupAction(input: PublicStudentSignupInput): Promise<StudentSignupActionResult> {
  return withErrorScope(async () => {
    try {
      const userAgent = (await headers()).get("user-agent") ?? undefined;
      const result = await submitPublicStudentSignup(input, { ip: await getClientIp(), userAgent });
      return { ok: true, result };
    } catch (error) {
      if (isApiError(error)) return { ok: false, error: error.message, ...(error.fields ? { fields: error.fields } : {}) };
      const reference = await reportError("public.student-signup", error, { source: "server" });
      return { ok: false, error: `Não foi possível enviar o cadastro. Tente de novo em instantes (código ${reference}).` };
    }
  });
}
