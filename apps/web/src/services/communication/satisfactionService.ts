import type {
  Client,
  Id,
  SatisfactionRoundPreview,
  SatisfactionRoundResult,
  SatisfactionRoundSummary,
  SatisfactionSurvey,
} from "@gestarahub/contracts";
import { dateInSpace } from "@gestarahub/core/date";
import { messageGuardian } from "@gestarahub/core/payer";
import { surveyPageUrl } from "@/lib/payment-page";
import { fillMessage, whatsappNumber } from "@/lib/whatsapp";
import { apiError, clone, newId, nowIso, readOp, writeOp } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { getCurrentActor } from "@/services/world/actor";
import { whatsappConsentGranted } from "../clients/clientConsentRules";
import { assertFeature } from "../subscription/subscriptionService";
import {
  awaitingMetaApproval,
  connectionView,
  dispatchOfficial,
  ensureLogs,
  ensureTemplates,
  newLog,
  officialTemplateFor,
} from "./communicationRules";
import {
  newSurveyCode,
  satisfactionRounds,
  surveyEligibility,
  surveyExpiresAt,
  type SurveyEligibility,
} from "./satisfactionRules";

/**
 * Pesquisa de satisfacao (doc product/37, Pro): a equipe abre uma rodada, o
 * sistema cria um convite por aluno e envia o link. No WhatsApp oficial sai
 * pela fila; no assistido, cada convite vira um item do "Para fazer hoje".
 */

export function surveysStore(): SatisfactionSurvey[] {
  if (!store.satisfactionSurveys) store.satisfactionSurveys = [];
  return store.satisfactionSurveys;
}

/** Para quem vai: o responsavel do menor ou o proprio aluno (com WhatsApp valido). */
export function surveyRecipientOf(client: Client, today: string): { name: string; phone: string; guardian: boolean } | undefined {
  const guardian = messageGuardian(client, today);
  if (guardian && whatsappNumber(guardian.phone)) return { ...guardian, guardian: true };
  if (client.phone && whatsappNumber(client.phone)) return { name: client.name, phone: client.phone, guardian: false };
  return undefined;
}

function randomBytes(size: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(size));
}

function candidates(today: string): { client: Client; eligibility: SurveyEligibility }[] {
  const since = new Map<Id, string>();
  for (const e of store.enrollments) {
    if (e.status !== "active") continue;
    const day = dateInSpace(e.enrolledAt);
    const current = since.get(e.studentId);
    if (!current || day < current) since.set(e.studentId, day);
  }
  const lastSurvey = new Map<Id, string>();
  for (const s of surveysStore()) {
    const day = dateInSpace(s.createdAt);
    if ((lastSurvey.get(s.studentId) ?? "") < day) lastSurvey.set(s.studentId, day);
  }
  const out: { client: Client; eligibility: SurveyEligibility }[] = [];
  for (const client of store.clients) {
    if (client.status !== "active") continue;
    const eligibility = surveyEligibility(
      {
        enrolledSince: since.get(client.id),
        reachable: whatsappConsentGranted(client) && Boolean(surveyRecipientOf(client, today)),
        lastSurveyOn: lastSurvey.get(client.id),
      },
      today,
    );
    if (eligibility) out.push({ client, eligibility });
  }
  return out;
}

function officialReady(): { official: boolean; awaitingMeta: boolean } {
  if (connectionView().mode !== "official") return { official: false, awaitingMeta: false };
  const template = ensureTemplates().find((t) => t.trigger === "satisfaction_survey");
  const awaiting = !template || awaitingMetaApproval(template);
  return { official: !awaiting, awaitingMeta: awaiting };
}

export const satisfactionService = {
  /** Quantos vao receber, antes de enviar. */
  previewSatisfactionRound(): Promise<SatisfactionRoundPreview> {
    return readOp(async () => {
      assertFeature("satisfaction_survey");
      const list = candidates(dateInSpace());
      const count = (e: SurveyEligibility) => list.filter((c) => c.eligibility === e).length;
      const ready = officialReady();
      return {
        eligible: count("eligible"),
        recent: count("recent"),
        noContact: count("noContact"),
        tooNew: count("tooNew"),
        mode: ready.official ? "official" : "assisted",
        ...(ready.awaitingMeta ? { awaitingMeta: true } : {}),
      };
    });
  },

  /** Abre a rodada: um convite por aluno; no oficial, envia pela fila. */
  startSatisfactionRound(): Promise<SatisfactionRoundResult> {
    return writeOp(async () => {
      assertFeature("satisfaction_survey");
      const now = new Date();
      const today = dateInSpace(now);
      const eligible = candidates(today).filter((c) => c.eligibility === "eligible");
      if (eligible.length === 0) {
        throw apiError("CONFLICT", "Nenhum aluno para receber a pesquisa agora.", { httpStatus: 409 });
      }
      const roundId = newId();
      const at = nowIso();
      const sentBy = getCurrentActor()?.userId;
      const template = ensureTemplates().find((t) => t.trigger === "satisfaction_survey");
      const official = officialReady().official && template;
      const surveys = surveysStore();
      const logs = ensureLogs();
      let queued = 0;
      for (const { client } of eligible) {
        const recipient = surveyRecipientOf(client, today)!;
        const survey: SatisfactionSurvey = {
          id: newId(),
          organizationId: store.organization.id,
          roundId,
          studentId: client.id,
          code: newSurveyCode(randomBytes),
          recipient: recipient.guardian ? "guardian" : "student",
          ...(sentBy ? { sentBy } : {}),
          expiresAt: surveyExpiresAt(now),
          createdAt: at,
          updatedAt: at,
        };
        surveys.push(survey);
        if (!official) continue;
        const variables = { aluno: recipient.name, empresa: store.organization.name, link_pagamento: surveyPageUrl(survey.code) };
        const content = fillMessage(template.content, variables);
        const log = newLog(
          { recipientName: recipient.name, recipientPhone: recipient.phone, trigger: "satisfaction_survey", clientId: client.id, content },
          "delivered",
        );
        const metaTemplate = officialTemplateFor("satisfaction_survey", content, variables);
        if (metaTemplate) log.metaTemplate = metaTemplate;
        dispatchOfficial(log);
        logs.unshift(log);
        queued += 1;
      }
      return { roundId, invited: eligible.length, queued };
    });
  },

  /** Rodadas com o NPS, os grupos e os comentarios (proprietario e gerente). */
  listSatisfactionRounds(): Promise<SatisfactionRoundSummary[]> {
    return readOp(async () => {
      assertFeature("satisfaction_survey");
      const names = new Map(store.clients.map((c) => [c.id, c.name]));
      return clone(satisfactionRounds(surveysStore(), (id) => names.get(id) ?? "Aluno excluído", new Date()));
    });
  },
};
