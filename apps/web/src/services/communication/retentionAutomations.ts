import type { Client, MessageLog, MessageTemplate, MessageTrigger } from "@gestarahub/contracts";
import { addDays, format, parseISO } from "date-fns";
import { dateInSpace, timeInSpace } from "@gestarahub/core/date";
import { formatDayMonth } from "@gestarahub/core/format";
import { messageGuardian } from "@gestarahub/core/payer";
import { selectEndingPackages } from "@/lib/package-ending";
import { packageRemainingText } from "@/lib/messages/message-values";
import { fillMessage, whatsappNumber } from "@/lib/whatsapp";
import { persistLocal } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { attendanceService } from "../classes/attendanceService";
import { studentPackagesService } from "../billing/studentPackagesService";
import { whatsappConsentGranted } from "../clients/clientConsentRules";
import { confirmedRegistrations, eventSessionsStore, eventsStore, registrationCoversDay } from "../events/eventShared";
import { tenantHasFeature } from "../subscription/subscriptionService";
import {
  awaitingMetaApproval,
  connectionView,
  dispatchOfficial,
  ensureConnection,
  ensureLogs,
  ensureTemplates,
  newLog,
  officialTemplateFor,
  reminderAlreadyHandled,
} from "./communicationRules";

/**
 * Automaticos de relacionamento do Pro (doc product/25, 26/12/2026): "Sentimos
 * sua falta", "Pacote acabando" e "Evento amanha". Rodam na rotina de hora em
 * hora (`retentionAutomationsCron.ts`), como os parabens, com as mesmas travas:
 * Pro, WhatsApp oficial, modelo ligado e aprovado, horario do modelo dentro da
 * janela de envio e autorizacao do aluno. Aluno menor: vai para o responsavel,
 * como a cobranca.
 */

/** "Sentimos sua falta" so para quem faltou nos ultimos dias (nao chama casos antigos). */
export const ABSENCE_RECENT_DAYS = 7;

export interface RetentionRunResult {
  absence: number;
  packages: number;
  events: number;
}

/** Modelo ligado, aprovado e ja no horario (no fuso do espaco). */
function readyTemplate(trigger: MessageTrigger, now: Date): MessageTemplate | undefined {
  const template = ensureTemplates().find((t) => t.trigger === trigger);
  if (!template?.enabled || awaitingMetaApproval(template)) return undefined;
  if (timeInSpace(now) < template.sendHour) return undefined;
  return template;
}

/** Dentro da janela de envio automatico do espaco. */
function inSendWindow(now: Date): boolean {
  const window = ensureConnection().allowedSendHours;
  if (!window) return true;
  const hour = timeInSpace(now);
  return hour >= window.start && hour <= window.end;
}

/** Para quem vai: o responsavel do menor (com telefone) ou o proprio aluno. */
function recipientOf(client: Client, today: string): { name: string; phone: string } | undefined {
  const guardian = messageGuardian(client, today);
  if (guardian && whatsappNumber(guardian.phone)) return guardian;
  if (client.phone && whatsappNumber(client.phone)) return { name: client.name, phone: client.phone };
  return undefined;
}

function activeClient(id: string): Client | undefined {
  const client = store.clients.find((c) => c.id === id);
  return client && client.status === "active" ? client : undefined;
}

function send(
  logs: MessageLog[],
  template: MessageTemplate,
  client: Client,
  recipient: { name: string; phone: string },
  variables: Record<string, string>,
): void {
  const content = fillMessage(template.content, variables);
  const log = newLog(
    { recipientName: recipient.name, recipientPhone: recipient.phone, trigger: template.trigger, clientId: client.id, content },
    "delivered",
  );
  log.automatic = true;
  const metaTemplate = officialTemplateFor(template.trigger, content, variables);
  if (metaTemplate) log.metaTemplate = metaTemplate;
  dispatchOfficial(log);
  logs.unshift(log);
}

/** Mensagens do aluno com o gatilho desde um dia (no fuso do espaco). */
function sentSince(logs: readonly MessageLog[], trigger: MessageTrigger, clientId: string, since: string): MessageLog[] {
  return logs.filter((log) => log.trigger === trigger && log.clientId === clientId && dateInSpace(log.sentAt) >= since);
}

async function runAbsence(now: Date, today: string, logs: MessageLog[]): Promise<number> {
  const template = readyTemplate("absence_alert", now);
  if (!template) return 0;
  const minStreak = Math.max(1, template.daysOffset || 3);
  const recentFrom = format(addDays(parseISO(today), -ABSENCE_RECENT_DAYS), "yyyy-MM-dd");
  let sent = 0;
  for (const streak of await attendanceService.listAbsenceStreaks(minStreak)) {
    if (!streak.lastAbsentOn || streak.lastAbsentOn < recentFrom) continue;
    const client = activeClient(streak.studentId);
    if (!client || !whatsappConsentGranted(client)) continue;
    const recipient = recipientOf(client, today);
    if (!recipient) continue;
    // Uma vez por sequencia de faltas: voltou e faltou de novo, e outra sequencia.
    if (reminderAlreadyHandled(sentSince(logs, "absence_alert", client.id, streak.since))) continue;
    send(logs, template, client, recipient, { aluno: client.name, empresa: store.organization.name });
    sent += 1;
  }
  return sent;
}

async function runPackages(now: Date, today: string, logs: MessageLog[]): Promise<number> {
  const template = readyTemplate("package_ending", now);
  if (!template) return 0;
  const daysBefore = Math.max(1, template.daysOffset || 7);
  const packages = await studentPackagesService.listStudentPackages();
  let sent = 0;
  for (const { pkg, reason, daysToExpire } of selectEndingPackages(packages, today)) {
    // O prazo do modelo vale para "vencendo"; ultima aula, sem aulas e vencido sempre.
    if (reason === "expiring" && daysToExpire !== undefined && daysToExpire > daysBefore) continue;
    const client = activeClient(pkg.studentId);
    if (!client || !whatsappConsentGranted(client)) continue;
    const recipient = recipientOf(client, today);
    if (!recipient) continue;
    // Uma vez por pacote (o mesmo "Avisado" do Para fazer hoje: desde a compra).
    if (reminderAlreadyHandled(sentSince(logs, "package_ending", client.id, pkg.purchasedAt))) continue;
    send(logs, template, client, recipient, {
      aluno: client.name,
      empresa: store.organization.name,
      pacote: pkg.name,
      restante: packageRemainingText(pkg, today),
    });
    sent += 1;
  }
  return sent;
}

function runEvents(now: Date, today: string, logs: MessageLog[]): number {
  const template = readyTemplate("event_reminder", now);
  if (!template) return 0;
  const tomorrow = format(addDays(parseISO(today), 1), "yyyy-MM-dd");
  let sent = 0;
  for (const day of eventSessionsStore()) {
    if (day.date !== tomorrow || day.status === "canceled") continue;
    const event = eventsStore().find((e) => e.id === day.eventId);
    if (!event || event.status !== "active") continue;
    for (const registration of confirmedRegistrations(event.id)) {
      if (!registrationCoversDay(registration, day.id)) continue;
      const client = activeClient(registration.studentId);
      if (!client || !whatsappConsentGranted(client)) continue;
      const recipient = recipientOf(client, today);
      if (!recipient) continue;
      // Um aviso por inscrito no dia (o mesmo "Avisado hoje" do Para fazer hoje).
      if (reminderAlreadyHandled(sentSince(logs, "event_reminder", client.id, today))) continue;
      send(logs, template, client, recipient, {
        aluno: client.name,
        empresa: store.organization.name,
        evento: event.name,
        dia: formatDayMonth(day.date),
        horario: `${day.start} às ${day.end}`,
      });
      sent += 1;
    }
  }
  return sent;
}

/** Os tres automaticos de um espaco; devolve quantos sairam de cada. */
export async function runRetentionAutomations(now: Date = new Date()): Promise<RetentionRunResult> {
  const none = { absence: 0, packages: 0, events: 0 };
  if (!tenantHasFeature("messaging") || connectionView().mode !== "official") return none;
  if (!inSendWindow(now)) return none;
  const today = dateInSpace(now);
  const logs = ensureLogs();
  const result = {
    absence: await runAbsence(now, today, logs),
    packages: await runPackages(now, today, logs),
    events: runEvents(now, today, logs),
  };
  if (result.absence + result.packages + result.events > 0) persistLocal();
  return result;
}

