"use server";

import type { AuditLogEntry, AuditLogFilter, PaginatedResult } from "@gestarahub/contracts";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "./auditLogWriter";
import { requireTenant } from "../server/tenant";
import { auditLogPageFor } from "./auditLogPage";
import type { RecordAuditInput } from "./auditLogService";
import { logError, withErrorScope } from "@/lib/log";

/**
 * Grava um evento de auditoria de uma acao que rodou no navegador (os metodos
 * que nao passam pelo servidor). O navegador so diz O QUE aconteceu; QUEM fez,
 * o espaco, a hora e o id saem da sessao (auditLogWriter). Revisao de seguranca
 * de 21/12/2026: acao e tipo do alvo so da lista do contrato, mudancas com
 * tamanho limitado, sem a marca de seguranca (so o servidor marca) e com limite
 * por pessoa, para um membro nao encher a Auditoria de eventos inventados.
 */
export async function recordAuditLogInDb(input: RecordAuditInput & { unitId?: string }): Promise<void> {
  return withErrorScope(async () => {
    try {
      const ctx = await requireTenant();
      const allowed = await checkRateLimit({ key: `audit:${ctx.userId}`, maxRequests: 300, windowSeconds: 600 });
      if (!allowed) return;
      await writeAuditLog(ctx, input, { allowSecurity: false });
    } catch (err) {
      logError("[auditLogBackend] Erro ao gravar audit log no Postgres:", err);
    }
  });
}

/** Uma pagina do log para quem esta na sessao (perfil da sessao, nunca do navegador). */
export async function listAuditLogPage(
  filter: AuditLogFilter | undefined,
  page: number,
  pageSize: number,
): Promise<PaginatedResult<AuditLogEntry>> {
  return withErrorScope(async () => {
    const ctx = await requireTenant();
    ctx.require("audit:view");
    return auditLogPageFor(ctx, filter, page, pageSize);
  });
}
