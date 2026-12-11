"use server";

import { withErrorScope } from "@/lib/log";

import type { MessageLog, MessageLogFilter, MessageLogGroupPage, PaginatedResult } from "@gestarahub/contracts";
import { requireTenant } from "../server/tenant";
import { messageLogGroupPageFor, messageLogPageFor } from "./messageLogPage";

/** Uma pagina do historico de mensagens do espaco da sessao (doc 19, secao 12). */
export async function listMessageLogPage(filter: MessageLogFilter | undefined): Promise<PaginatedResult<MessageLog>> {
  return withErrorScope(async () => {
    const ctx = await requireTenant();
    ctx.require("communication:view");
    return messageLogPageFor(ctx, filter);
  });
}

/**
 * Situacao de uma mensagem que saiu "Na fila" (10/12/2026): a tela acompanha ate
 * a Meta responder, para nao mostrar sucesso de algo que falhou. Enviada, a
 * linha troca o id pelo da Meta; sem a linha com o id antigo, foi enviada.
 */
export async function getMessageDeliveryStatus(
  logId: string,
): Promise<{ status: MessageLog["status"]; errorReason?: string }> {
  return withErrorScope(async () => {
    const ctx = await requireTenant();
    ctx.require("communication:view");
    const { data, error } = await ctx.client
      .from("message_logs")
      .select("status, error_reason")
      .eq("organization_id", ctx.organizationId)
      .eq("id", logId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return { status: "sent" };
    return {
      status: data.status as MessageLog["status"],
      ...(data.error_reason ? { errorReason: String(data.error_reason) } : {}),
    };
  });
}

/** Uma pagina do historico agrupado por aluno (doc product/25, 10/12/2026). */
export async function listMessageLogGroupPage(filter: MessageLogFilter | undefined): Promise<MessageLogGroupPage> {
  return withErrorScope(async () => {
    const ctx = await requireTenant();
    ctx.require("communication:view");
    return messageLogGroupPageFor(ctx, filter);
  });
}
