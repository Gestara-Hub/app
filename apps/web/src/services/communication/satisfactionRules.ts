import type {
  DateISO,
  DateTimeISO,
  Id,
  SatisfactionAnswerView,
  SatisfactionGroup,
  SatisfactionRoundSummary,
  SatisfactionSurvey,
} from "@gestarahub/contracts";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";

/** Pesquisa de satisfacao (doc product/37), pura. */
export const SURVEY_LINK_DAYS = 14;
/** Matriculado ha pelo menos tantos dias. */
export const SURVEY_MIN_ENROLLED_DAYS = 60;
/** No maximo uma pesquisa por aluno nesse intervalo. */
export const SURVEY_REPEAT_DAYS = 90;
export const SURVEY_COMMENT_MAX = 1000;
/** Nota baixa fica no "Para fazer hoje" por tantos dias. */
export const SURVEY_LOW_SCORE_DAYS = 14;

export function npsGroupOf(score: number): SatisfactionGroup {
  if (score >= 9) return "promoter";
  if (score >= 7) return "passive";
  return "detractor";
}

/** NPS: % de 9 e 10 menos % de 0 a 6, arredondado. */
export function npsOf(scores: readonly number[]): number | undefined {
  if (scores.length === 0) return undefined;
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  return Math.round(((promoters - detractors) / scores.length) * 100);
}

export type SurveyEligibility = "eligible" | "recent" | "noContact" | "tooNew";

export interface SurveyCandidate {
  /** Primeira matricula ativa (dia, no fuso do espaco); ausente = sem matricula ativa. */
  enrolledSince?: DateISO;
  /** Autorizou o WhatsApp e tem telefone (dele ou do responsavel). */
  reachable: boolean;
  /** Ultimo convite (dia), de qualquer rodada. */
  lastSurveyOn?: DateISO;
}

/** `null` = fora da pesquisa (sem matricula ativa). */
export function surveyEligibility(c: SurveyCandidate, today: DateISO): SurveyEligibility | null {
  if (!c.enrolledSince) return null;
  if (c.lastSurveyOn && differenceInCalendarDays(parseISO(today), parseISO(c.lastSurveyOn)) < SURVEY_REPEAT_DAYS) return "recent";
  if (differenceInCalendarDays(parseISO(today), parseISO(c.enrolledSince)) < SURVEY_MIN_ENROLLED_DAYS) return "tooNew";
  if (!c.reachable) return "noContact";
  return "eligible";
}

export function surveyExpiresAt(now: Date): DateTimeISO {
  return addDays(now, SURVEY_LINK_DAYS).toISOString();
}

export function surveyStatus(s: Pick<SatisfactionSurvey, "answeredAt" | "expiresAt">, now: Date): "open" | "answered" | "expired" {
  if (s.answeredAt) return "answered";
  return Date.parse(s.expiresAt) <= now.getTime() ? "expired" : "open";
}

/** Codigo do link: 24 letras e numeros, sem dado pessoal. */
export function newSurveyCode(random: (size: number) => Uint8Array): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(random(24), (b) => alphabet[b % alphabet.length]).join("");
}

/** Resposta da pagina publica: nota inteira de 0 a 10 e comentario aparado. */
export function cleanSurveyAnswer(score: unknown, comment: unknown): { score: number; comment?: string } | null {
  if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 10) return null;
  const text = typeof comment === "string" ? comment.trim().slice(0, SURVEY_COMMENT_MAX) : "";
  return text ? { score, comment: text } : { score };
}

/** Rodadas, a mais nova primeiro, com o NPS e as respostas. */
export function satisfactionRounds(
  surveys: readonly SatisfactionSurvey[],
  nameOf: (studentId: Id) => string,
  now: Date,
): SatisfactionRoundSummary[] {
  const byRound = new Map<Id, SatisfactionSurvey[]>();
  for (const s of surveys) byRound.set(s.roundId, [...(byRound.get(s.roundId) ?? []), s]);
  const rounds: SatisfactionRoundSummary[] = [];
  for (const [roundId, list] of byRound) {
    const answers: SatisfactionAnswerView[] = list
      .filter((s) => s.answeredAt && s.score !== undefined)
      .map((s) => ({
        surveyId: s.id,
        studentId: s.studentId,
        studentName: nameOf(s.studentId),
        score: s.score as number,
        group: npsGroupOf(s.score as number),
        ...(s.comment ? { comment: s.comment } : {}),
        answeredAt: s.answeredAt as string,
      }))
      .sort((a, b) => a.score - b.score || b.answeredAt.localeCompare(a.answeredAt));
    const scores = answers.map((a) => a.score);
    const nps = npsOf(scores);
    rounds.push({
      roundId,
      startedAt: list.map((s) => s.createdAt).sort()[0],
      invited: list.length,
      answered: answers.length,
      ...(nps !== undefined ? { nps } : {}),
      promoters: answers.filter((a) => a.group === "promoter").length,
      passives: answers.filter((a) => a.group === "passive").length,
      detractors: answers.filter((a) => a.group === "detractor").length,
      open: list.filter((s) => surveyStatus(s, now) === "open").length,
      answers,
    });
  }
  return rounds.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Dia limite da nota baixa no "Para fazer hoje". */
export function lowScoreSince(today: DateISO): DateISO {
  return format(addDays(parseISO(today), -SURVEY_LOW_SCORE_DAYS), "yyyy-MM-dd");
}
