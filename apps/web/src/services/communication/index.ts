import type { MessageLog, MessageLogFilter, MessageLogGroupPage, PaginatedResult } from "@gestarahub/contracts";
import { delegateAll, realAccountInBrowser } from "../world/delegate";
import { getMessageDeliveryStatus, listMessageLogGroupPage, listMessageLogPage } from "./messagesBackend";
import { connectionService } from "./connectionService";
import { templatesService } from "./templatesService";
import { messagesService } from "./messagesService";
import { remindersService } from "./remindersService";
import { satisfactionService } from "./satisfactionService";

export { connectionService, templatesService, messagesService };
export { whatsappClient } from "./whatsappClient";
export { processWhatsAppStatusUpdate, handleWhatsAppWebhookPayload } from "./whatsappWebhook";
export { runBillingReminders, runBirthdayGreetings } from "./communicationRules";
export { messageKindMatches } from "./messagesService";

/** Objeto legado: os mesmos metodos de antes, compostos dos sub-servicos. */
export const communicationServiceImpl = {
  ...connectionService,
  ...templatesService,
  ...messagesService,
  ...remindersService,
  ...satisfactionService,
};

/** Conta real no navegador: roda no servidor sobre o banco (doc 15, fatia 2). */
export const communicationService = delegateAll("communication", communicationServiceImpl);

/**
 * Uma pagina do historico de mensagens. Conta real: filtros e paginacao no
 * banco (sem carregar o historico inteiro); espaco local: o mesmo filtro em memoria.
 */
export function messageLogsPage(filter?: MessageLogFilter): Promise<PaginatedResult<MessageLog>> {
  if (realAccountInBrowser()) return listMessageLogPage(filter);
  return communicationService.listLogsPaginated(filter);
}

/**
 * Situacao atual de uma mensagem "Na fila" (conta real). Espaco local nao tem
 * fila: a mensagem ja nasce com a situacao final, entao nao ha o que consultar.
 */
export function messageDeliveryStatus(logId: string): Promise<{ status: MessageLog["status"]; errorReason?: string }> | null {
  return realAccountInBrowser() ? getMessageDeliveryStatus(logId) : null;
}

/** Uma pagina do historico agrupado por aluno; conta real no banco, espaco local em memoria. */
export function messageLogGroupsPage(filter?: MessageLogFilter): Promise<MessageLogGroupPage> {
  if (realAccountInBrowser()) return listMessageLogGroupPage(filter);
  return communicationService.listLogGroupsPaginated(filter);
}
