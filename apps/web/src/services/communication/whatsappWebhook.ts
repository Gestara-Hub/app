import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  MetaTemplateStatus,
  WhatsAppTemplateStatusValue,
  WhatsAppWebhookPayload,
  WhatsAppWebhookStatus,
  WhatsAppWebhookValue,
} from "@/lib/whatsapp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError, logWarn } from "@/lib/log";
import { applyWhatsAppOptOut, isOptOutText } from "./whatsappOptOut";
import { metaReasonForCode } from "./whatsappClient";

/**
 * Avisos da Meta (doc technical/07 §1.4). Cada aviso chega pela conta do
 * espaco: o numero (`phone_number_id`) diz de qual espaco sao os status de
 * entrega e as respostas; a conta (`waba_id`) diz de quem e o modelo.
 */

const TEMPLATE_STATUSES: readonly MetaTemplateStatus[] = ["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED"];

function adminClient(): SupabaseClient | null {
  try {
    return createSupabaseAdminClient();
  } catch {
    // Sem banco (demonstracao): nada a gravar.
    return null;
  }
}

/** Espaco dono do numero que recebeu o aviso (credenciais do proprio numero). */
async function organizationByPhoneNumberId(admin: SupabaseClient, phoneNumberId: string | undefined): Promise<string | null> {
  if (!phoneNumberId) return null;
  const { data } = await admin
    .from("whatsapp_credentials")
    .select("organization_id")
    .eq("phone_number_id", phoneNumberId)
    .maybeSingle();
  return data ? String(data.organization_id) : null;
}

/**
 * De qual situacao cada aviso pode partir: a situacao so avanca (enviada,
 * entregue, lida). A Meta nao garante a ordem dos avisos: um "entregue" que
 * chega depois do "lida" nao pode voltar a mensagem para entregue.
 */
const ADVANCES_FROM: Record<WhatsAppWebhookStatus["status"], readonly string[]> = {
  sent: ["opened", "queued"],
  delivered: ["opened", "queued", "sent"],
  read: ["opened", "queued", "sent", "delivered"],
  failed: ["opened", "queued", "sent"],
};

/**
 * Espera antes de cada nova tentativa quando o aviso chega antes do registro.
 * O envio grava o id da Meta (`wamid`) so depois que a Meta responde
 * (`messageDelivery.ts`), e a falha de um texto fora da janela de 24 horas
 * chega quase junto: sem nova tentativa, o aviso se perdia e a mensagem ficava
 * "Enviada" para sempre (04/12/2026).
 */
export const MISSING_LOG_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 3000];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Aviso de ate 2 minutos atras (sem horario, conta como recente). */
const RECENT_STATUS_MS = 2 * 60 * 1000;
function statusIsRecent(timestamp: string | undefined, now = Date.now()): boolean {
  const seconds = Number(timestamp);
  if (!timestamp || !Number.isFinite(seconds)) return true;
  return now - seconds * 1000 <= RECENT_STATUS_MS;
}

/**
 * Atualiza a entrega e a leitura de uma mensagem enviada. Com o espaco
 * conhecido, so a mensagem dele (o id da Meta nao se repete, mas o filtro
 * nao custa). Lida: as anteriores para o mesmo numero, ja enviadas, tambem
 * foram lidas (quem abre a conversa le tudo; a Meta pode avisar so a ultima).
 * Registro ainda sem o id da Meta: tenta de novo (MISSING_LOG_RETRY_DELAYS_MS).
 */
export async function processWhatsAppStatusUpdate(
  status: WhatsAppWebhookStatus,
  organizationId?: string | null,
  admin: SupabaseClient | null = adminClient(),
  retryDelaysMs: readonly number[] = MISSING_LOG_RETRY_DELAYS_MS,
): Promise<void> {
  const wamid = status.id;
  const mappedStatus = status.status;
  const timestampIso = status.timestamp
    ? new Date(Number(status.timestamp) * 1000).toISOString()
    : new Date().toISOString();

  const errorReason =
    status.status === "failed"
      ? metaReasonForCode(status.errors?.[0]?.code, status.errors?.[0]?.message || status.errors?.[0]?.title)
      : undefined;

  // O aviso chega fora de um espaco carregado: grava direto no banco (o gatilho
  // do banco sobe a versao do espaco, e a proxima leitura ja ve).
  if (!admin) return;
  const updateData: Record<string, unknown> = { status: mappedStatus };
  if (mappedStatus === "read") updateData.read_at = timestampIso;
  if (errorReason) updateData.error_reason = errorReason;

  for (let attempt = 0; ; attempt += 1) {
    let query = admin
      .from("message_logs")
      .update(updateData)
      .eq("id", wamid)
      .in("status", [...(ADVANCES_FROM[mappedStatus] ?? [])]);
    if (organizationId) query = query.eq("organization_id", organizationId);
    const { data, error } = await query.select("id");
    if (error) {
      logWarn(`[WhatsApp Webhook] Erro ao atualizar status no banco para ${wamid}:`, error);
      return;
    }
    if ((data?.length ?? 0) > 0) break;

    // Nada mudou: ou a situacao ja estava a frente (aviso fora de ordem, tudo
    // certo), ou o registro ainda nao tem o id da Meta. "Enviada" o proprio
    // envio grava, entao so os outros avisos esperam.
    if (mappedStatus === "sent") return;
    let exists = admin.from("message_logs").select("id, status").eq("id", wamid);
    if (organizationId) exists = exists.eq("organization_id", organizationId);
    const { data: found } = await exists.maybeSingle();
    if (found) {
      // Apareceu entre a gravacao e a conferencia: grava de novo na hora.
      if ((ADVANCES_FROM[mappedStatus] ?? []).includes(String(found.status)) && attempt <= retryDelaysMs.length) continue;
      return;
    }
    // Mensagem que nao e deste banco: enviada por outro ambiente com o mesmo
    // numero (teste local, homologacao) ou fora do app. A Meta avisa todos os
    // webhooks da conta, entao e esperado: ignora sem registrar erro (antes
    // enchia o registro de erros de producao, 15/12/2026). Aviso antigo nao
    // espera: a corrida com o envio so acontece nos primeiros segundos.
    const delay = statusIsRecent(status.timestamp) ? retryDelaysMs[attempt] : undefined;
    if (delay === undefined) return;
    await sleep(delay);
  }

  if (mappedStatus === "read" && organizationId) await markEarlierAsRead(admin, wamid, organizationId, timestampIso);
}

/** Mensagens anteriores para o mesmo numero, enviadas ou entregues: viram lidas. */
async function markEarlierAsRead(
  admin: SupabaseClient,
  wamid: string,
  organizationId: string,
  readAt: string,
): Promise<void> {
  const { data: row } = await admin
    .from("message_logs")
    .select("recipient_phone, sent_at")
    .eq("id", wamid)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!row) return;
  const { error } = await admin
    .from("message_logs")
    .update({ status: "read", read_at: readAt })
    .eq("organization_id", organizationId)
    .eq("recipient_phone", row.recipient_phone)
    .lt("sent_at", row.sent_at)
    .in("status", ["sent", "delivered"]);
  if (error) logWarn(`[WhatsApp Webhook] Leitura das anteriores a ${wamid} não gravada:`, error);
}

/**
 * Situacao nova de um modelo (aprovado, recusado, pausado, desativado): grava
 * no modelo dos espacos daquela conta. Antes so mudava a memoria do servidor.
 */
export async function processTemplateStatusUpdate(
  wabaId: string,
  value: WhatsAppTemplateStatusValue,
  admin: SupabaseClient | null = adminClient(),
): Promise<number> {
  const name = value.message_template_name;
  const event = String(value.event ?? "").toUpperCase() as MetaTemplateStatus;
  if (!name || !TEMPLATE_STATUSES.includes(event)) return 0;
  if (value.message_template_language && value.message_template_language !== "pt_BR") return 0;
  const reason = event === "REJECTED" && value.reason && value.reason !== "NONE" ? value.reason : null;

  if (!admin) return 0;

  const { data: owners } = await admin.from("whatsapp_credentials").select("organization_id").eq("waba_id", wabaId);
  const organizations = (owners ?? []).map((row) => String(row.organization_id));
  if (organizations.length === 0) return 0;
  const { data, error } = await admin
    .from("message_templates")
    .update({ meta_status: event, meta_rejection_reason: reason })
    .in("organization_id", organizations)
    .eq("meta_template_name", name)
    .select("id");
  if (error) {
    logWarn(`[WhatsApp Webhook] Situação do modelo ${name} não gravada:`, error);
    return 0;
  }
  return data?.length ?? 0;
}

async function processMessagesChange(
  admin: SupabaseClient | null,
  value: WhatsAppWebhookValue,
  counters: { statusesProcessed: number; messagesReceived: number },
): Promise<void> {
  const organizationId = admin ? await organizationByPhoneNumberId(admin, value.metadata?.phone_number_id) : null;

  // 1. Entrega, leitura e falha.
  for (const status of value.statuses ?? []) {
    try {
      await processWhatsAppStatusUpdate(status, organizationId, admin);
      counters.statusesProcessed += 1;
    } catch (err) {
      logError("[WhatsApp Webhook] Erro ao processar atualização de status:", err);
    }
  }

  // 2. Respostas dos alunos. "SAIR", "PARAR" ou "CANCELAR" param o envio
  // oficial do espaco (doc product/27 M2).
  const messages = value.messages ?? [];
  counters.messagesReceived += messages.length;
  if (!admin) return;
  for (const message of messages) {
    if (message.type !== "text" || !isOptOutText(message.text?.body)) continue;
    try {
      await applyWhatsAppOptOut(admin, {
        from: message.from,
        organizationId,
        businessNumber: value.metadata?.display_phone_number,
      });
    } catch (err) {
      logError("[WhatsApp Webhook] Erro ao registrar o pedido para parar:", err);
    }
  }
}

/** Processa um aviso completo da Meta. */
export async function handleWhatsAppWebhookPayload(payload: WhatsAppWebhookPayload): Promise<{
  statusesProcessed: number;
  messagesReceived: number;
  templatesUpdated: number;
}> {
  const counters = { statusesProcessed: 0, messagesReceived: 0, templatesUpdated: 0 };
  if (payload.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) return counters;
  const admin = adminClient();

  for (const entry of payload.entry) {
    for (const change of entry.changes ?? []) {
      if (!change?.value) continue;
      if (change.field === "messages") {
        await processMessagesChange(admin, change.value as WhatsAppWebhookValue, counters);
      } else if (change.field === "message_template_status_update") {
        counters.templatesUpdated += await processTemplateStatusUpdate(
          String(entry.id),
          change.value as WhatsAppTemplateStatusValue,
          admin,
        );
      }
    }
  }
  return counters;
}
