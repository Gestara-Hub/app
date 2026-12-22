import { checkRateLimit } from "@/lib/security/rate-limit";
import { keepRequestAlive, requestOrganizationId, requestUserId } from "@/lib/log/server-sink";
import { reportError } from "@/lib/log";
import { recordSecurityEvent } from "@/lib/security/security-events";

/**
 * Alerta de pedidos recusados em serie (22/12/2026). Recusa de permissao (403)
 * e arquivo recusado (415) nao viram erro (`denied-request.ts`), entao ninguem
 * ficava sabendo de quem chamava o servidor a mao. Aqui cada recusa conta por
 * pessoa; passou de 30 em 10 minutos, um aviso no registro de erros e um
 * e-mail para `ERROR_DIGEST_EMAIL`, no maximo um por pessoa por hora.
 * Sessao vencida (401) nao conta: uma aba velha faz varias de uma vez.
 */
export const DENIED_BURST_LIMIT = 30;
export const DENIED_BURST_WINDOW_SECONDS = 600;
export const DENIED_BURST_EVENT = "security.denied_burst";

export function noteDeniedRequest(
  status: number | undefined,
  event: string,
  who?: { userId?: string; organizationId?: string },
): void {
  if (status !== 403 && status !== 415) return;
  const userId = who?.userId ?? requestUserId();
  // Cada recusa vira evento da tela Seguranca do painel (migracao 138).
  recordSecurityEvent({
    kind: status === 415 ? "upload_refused" : "denied",
    event,
    userId,
    organizationId: who?.organizationId ?? requestOrganizationId(),
  });
  if (!userId) return;
  keepRequestAlive(countDenied(userId, who?.organizationId ?? requestOrganizationId(), event));
}

async function countDenied(userId: string, organizationId: string | undefined, event: string): Promise<void> {
  const withinLimit = await checkRateLimit({
    key: `denied:${userId}`,
    maxRequests: DENIED_BURST_LIMIT,
    windowSeconds: DENIED_BURST_WINDOW_SECONDS,
  });
  if (withinLimit) return;
  // Um alerta por pessoa por hora.
  if (!(await checkRateLimit({ key: `denied_alert:${userId}`, maxRequests: 1, windowSeconds: 3600 }))) return;
  const detail = `Mais de ${DENIED_BURST_LIMIT} pedidos recusados em 10 minutos (o último: ${event}). Usuário ${userId}.`;
  await reportError(DENIED_BURST_EVENT, detail, { level: "warn", context: { userId, lastEvent: event } });
  const to = process.env.ERROR_DIGEST_EMAIL?.trim();
  if (!to || process.env.E2E_NOW) return;
  const { sendSecurityAlertEmail } = await import("@/lib/email/ses");
  await sendSecurityAlertEmail({ toEmail: to, title: "Pedidos recusados em série", detail, organizationId });
}
