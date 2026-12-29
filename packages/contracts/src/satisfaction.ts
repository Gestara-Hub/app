import type { DateTimeISO, Id } from "./common";

/**
 * Pesquisa de satisfacao (doc product/37, 28/12/2026, Pro). Cada linha e o
 * convite de um aluno numa rodada e, depois, a resposta: nota de 0 a 10 ("Quanto
 * voce indicaria...") e um comentario opcional. O link publico /p/s/<codigo>
 * vale 14 dias e so grava a resposta desta linha.
 */
export interface SatisfactionSurvey {
  id: Id;
  organizationId: Id;
  /** Rodada: os convites enviados juntos pela equipe. */
  roundId: Id;
  studentId: Id;
  code: string;
  /** Aluno menor: a pesquisa vai para o responsavel. */
  recipient: "student" | "guardian";
  sentBy?: Id;
  expiresAt: DateTimeISO;
  answeredAt?: DateTimeISO;
  /** 0 a 10. */
  score?: number;
  comment?: string;
  createdAt: DateTimeISO;
  updatedAt: DateTimeISO;
}

/** Quem a rodada alcanca, antes de enviar. */
export interface SatisfactionRoundPreview {
  /** Vao receber. */
  eligible: number;
  /** Responderam ou receberam ha menos de 90 dias. */
  recent: number;
  /** Sem autorizacao do WhatsApp ou sem telefone. */
  noContact: number;
  /** Matriculados ha menos de 60 dias. */
  tooNew: number;
  /** Envio pelo WhatsApp oficial (fila) ou assistido (Para fazer hoje). */
  mode: "official" | "assisted";
  /** Modelo do WhatsApp oficial ainda em analise na Meta: a rodada espera. */
  awaitingMeta?: boolean;
}

export interface SatisfactionRoundResult {
  roundId: Id;
  invited: number;
  /** Na fila do WhatsApp oficial; o resto fica no Para fazer hoje. */
  queued: number;
}

export type SatisfactionGroup = "promoter" | "passive" | "detractor";

export interface SatisfactionAnswerView {
  surveyId: Id;
  studentId: Id;
  studentName: string;
  score: number;
  group: SatisfactionGroup;
  comment?: string;
  answeredAt: DateTimeISO;
}

export interface SatisfactionRoundSummary {
  roundId: Id;
  startedAt: DateTimeISO;
  invited: number;
  answered: number;
  /** -100 a 100; ausente sem respostas. */
  nps?: number;
  promoters: number;
  passives: number;
  detractors: number;
  /** Pesquisas ainda abertas (dentro dos 14 dias e sem resposta). */
  open: number;
  answers: SatisfactionAnswerView[];
}

/** Pagina publica: so o nome do espaco, sem dado do aluno. */
export interface PublicSatisfactionSurvey {
  spaceName: string;
  status: "open" | "answered" | "expired";
}

export interface PublicSatisfactionAnswerInput {
  code: string;
  score: number;
  comment?: string;
}
