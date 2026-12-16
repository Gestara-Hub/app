import { emailLogEntry, type EmailKind } from "@gestarahub/core/email-log";
import type { SendSesEmailResult } from "@gestarahub/core/ses";
import { logError } from "@/lib/log";
import { requestOrganizationId } from "@/lib/log/server-sink";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Anota em `email_log` um envio que acabou de passar pelo Amazon SES (doc
 * technical/34). O espaco vem de quem chamou ou da sessao da requisicao. Nunca
 * lanca nem segura o envio: registro que falha so vai para o registro de erros.
 */
export async function recordEmail(
  input: { kind: EmailKind; toEmail: string; subject: string; organizationId?: string | null },
  result: SendSesEmailResult,
): Promise<void> {
  try {
    const entry = emailLogEntry({ ...input, organizationId: input.organizationId ?? requestOrganizationId() }, result);
    const { error } = await createSupabaseAdminClient()
      .from("email_log")
      .insert({
        organization_id: entry.organizationId,
        kind: entry.kind,
        to_email: entry.toEmail,
        subject: entry.subject,
        status: entry.status,
        error: entry.error,
        ses_message_id: entry.sesMessageId,
      })
      .abortSignal(AbortSignal.timeout(3000));
    if (error) throw error;
  } catch (err) {
    // No aviso de erro, so o console: registrar daqui mandaria outro aviso de erro.
    if (input.kind === "error_digest") console.error("[email-log] envio não registrado:", err);
    else logError("[email-log] Envio não registrado:", err);
  }
}
