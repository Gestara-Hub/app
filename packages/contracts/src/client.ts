import type { Address, DateISO, DateTimeISO, Id, RecordStatus, TenantScopeFields } from "./common";
import type { StudentStageGrades } from "./assessment";
import type { Category, ProgressionBeltColor } from "./category";
import type { PaginationParams } from "./pagination";

export type DiscountType = "percentage" | "fixed";

export interface StudentDiscount {
  type: DiscountType;
  value: number; // centavos se fixed (ex: 3000 = R$ 30,00) ou percentual (ex: 10 = 10%)
  reason?: string;
  /**
   * Bolsa (sempre percentual: 100 = integral). Integral gera a mensalidade como
   * "Isento" (`waived`); parcial cobra o valor reduzido com selo de bolsa.
   */
  scholarship?: boolean;
  /** Ultimo dia em que o desconto/bolsa vale; periodos depois voltam ao valor cheio. */
  validUntil?: DateISO;
}

export type MembershipStatus = "active" | "paused" | "canceled";

export type StudentBillingStrategy = "prorated" | "full_cycle";
export type StudentCyclePaymentTiming = "prepaid" | "postpaid";

export type EvaluationEntryTone = "positive" | "attention" | "general";

/**
 * Meta de treino do aluno na modalidade ("Drill lateral · 20", "Defesa de
 * costas"). Substitui os antigos "pontos a melhorar": sem `target`, funciona
 * como um foco que o professor marca como feito.
 */
export interface StudentGoal {
  id: Id;
  title: string;
  /** Quantidade alvo (opcional). */
  target?: number;
  /** Quanto ja foi feito (so conta com `target`). */
  progress: number;
  /** Feita: com alvo, ao chegar nele; sem alvo, marcada pelo professor. */
  completedAt?: DateISO;
  createdAt: DateTimeISO;
}

/** Avanco de meta registrado numa aula (guarda o titulo da epoca). */
export interface StudentGoalProgressEntry {
  goalId: Id;
  title: string;
  /** Quanto somou (meta com alvo). */
  amount?: number;
  /** Marcou como feita (meta sem alvo, ou chegou no alvo). */
  completed?: boolean;
}

/** Registro de aula do aluno (individual ou da turma inteira, pela chamada). */
export interface StudentEvaluationEntry {
  id: Id;
  date: DateISO;
  classGroupId?: Id;
  classGroupName?: string;
  sessionId?: Id;
  tone: EvaluationEntryTone;
  note: string;
  /** Anotacao da turma inteira (registro em lote na chamada). */
  classNote?: string;
  /** Lembrete para a proxima aula: aparece na chamada como "Para hoje". */
  nextClassNote?: string;
  goalProgress?: StudentGoalProgressEntry[];
  authorName?: string;
  createdAt: DateTimeISO;
}

export interface StudentPromotionHistoryEntry {
  id: Id;
  date: DateISO;
  fromLevelName?: string;
  fromSubLevel?: number;
  toLevelName: string;
  toLevelColor?: ProgressionBeltColor;
  toSubLevel: number;
  attendancesCompleted?: number;
  monthsInLevel?: number;
  isExam?: boolean;
  notes?: string;
  /** Quem graduou (professor ou banca), texto livre. */
  examiner?: string;
  /** Graduou num evento de graduacao (doc product/30 §4): repasse e certificados do evento. */
  eventId?: Id;
  createdAt: DateTimeISO;
}

/** Como o aluno chegou na modalidade ("Ponto de partida"). */
export type StudentProgressionOrigin = "started_here" | "transfer" | "before_system";

export interface StudentModalityProgression {
  modalityId: Id;
  modalityName?: string;
  levelId?: string;
  levelName: string;
  levelColor?: ProgressionBeltColor;
  subLevel: number;
  maxSubLevels?: number;
  promotedAt: DateISO;
  initialAttendanceOffset?: number;
  /** Ponto de partida: comecou aqui, veio de outra academia ou ja treinava antes do sistema. */
  origin?: StudentProgressionOrigin;
  /** Academia de origem (so `transfer`). */
  originAcademy?: string;
  /** Professor que graduou na origem (so `transfer`). */
  originTeacher?: string;
  nextExamDate?: DateISO;
  strengths: string[];
  /** Metas de treino (antes "pontos a melhorar"; migracao v29). */
  goals: StudentGoal[];
  evaluations: StudentEvaluationEntry[];
  promotionHistory: StudentPromotionHistoryEntry[];
  updatedAt: DateTimeISO;
}

export interface StudentModalityOverviewItem {
  modality: Category;
  isEnrolled: boolean;
  enrolledClassNames: string[];
  presentSincePromotion: number;
  totalPresentInModality: number;
  progression?: StudentModalityProgression;
  /** So com avaliacoes ligadas na modalidade: as notas da etapa atual (entram no "Apto"). */
  stageGrades?: StudentStageGrades;
}

export interface StudentProgressionOverview {
  studentId: Id;
  studentName: string;
  items: StudentModalityOverviewItem[];
}

/** Aluno no "Graduar vários" (doc product/30 §3): o que a tela precisa para o passo e o "Apto". */
export interface PromotionCandidate {
  studentId: Id;
  studentName: string;
  birthDate?: DateISO;
  progression?: StudentModalityProgression;
  /** Aulas desde a ultima graduacao (com o ponto de partida). */
  presentSincePromotion: number;
  stageGrades?: StudentStageGrades;
}

export interface PromotionCandidates {
  /** A modalidade com a trilha ja resolvida. */
  modality: Category;
  candidates: PromotionCandidate[];
}

/** Graduar varios de uma vez (doc product/30 §3): tudo ou nada, mesma data e examinador. */
export interface PromoteStudentsInput {
  modalityId: Id;
  /** Evento de graduacao (doc product/30 §4): cada aluno precisa estar inscrito nele. */
  eventId?: Id;
  date: DateISO;
  examiner?: string;
  notes?: string;
  items: { studentId: Id; toLevelId: string; toSubLevel: number }[];
}

/** Novo registro de aula de um aluno (o autor vem da sessao). */
export interface CreateStudentClassRecord {
  studentId: Id;
  modalityId: Id;
  classGroupId?: Id;
  classGroupName?: string;
  sessionId?: Id;
  date: DateISO;
  tone: EvaluationEntryTone;
  note?: string;
  nextClassNote?: string;
  goalProgress?: { goalId: Id; amount?: number; completed?: boolean }[];
}

/**
 * Registro da turma inteira pela chamada: vira um registro na ficha de cada
 * aluno marcado. Com `classNote`, todos os listados ganham o registro.
 */
export interface CreateClassRecordsBatch {
  sessionId: Id;
  classGroupId: Id;
  classGroupName: string;
  modalityId: Id;
  date: DateISO;
  classNote?: string;
  entries: { studentId: Id; tone?: EvaluationEntryTone; note?: string }[];
}

/**
 * Sugestoes de pontos fortes e de metas, aprendidas do que o espaco ja
 * preencheu na MESMA modalidade (sem listas fixas), do mais usado ao menos.
 */
export interface ProgressionTermSuggestions {
  strengths: string[];
  goals: string[];
}

/** Responsavel pelo aluno (pais, avos, tutor). */
export interface StudentGuardian {
  name: string;
  /** Parentesco em texto livre ("Mãe", "Pai", "Avó"...). */
  relationship?: string;
  phone?: string;
  email?: string;
  /** CPF (so digitos). Do responsavel financeiro, paga a cobranca online do aluno menor. */
  cpf?: string;
  /** Responsavel financeiro: paga a cobranca online quando o aluno e menor de idade. */
  financial?: boolean;
}

export type MinorConsentStatus =
  | "not_applicable"
  | "pending"
  | "confirmed_whatsapp"
  | "confirmed_paper";

/** unknown: sem registro; granted: autorizou; revoked: pediu para parar. */
export type WhatsAppConsentStatus = "unknown" | "granted" | "revoked";

export interface Client {
  id: Id;
  organizationId: Id;
  name: string;
  /** Opcional desde 09/11/2026 (aluno experimental so com o nome); sem ele, nada de WhatsApp ate completar. */
  phone?: string;
  email?: string;
  /** Aniversariantes do mes/dia (relatorio, avisos, mensagem de parabens). */
  birthDate?: DateISO;
  /** CPF do aluno (so digitos): pagador da cobranca online quando maior de idade. */
  cpf?: string;
  /** Responsaveis (menores de idade ou contato extra). */
  guardians?: StudentGuardian[];
  notes?: string;
  address?: Address;
  // Gestão de planos e mensalidade (vínculo no aluno)
  planId?: Id;
  planStartDate?: DateISO; // Data de início da vigência do plano (ex: '2026-09-21')
  /**
   * Aluno antigo cadastrado agora sem os meses passados: as mensalidades que
   * vencem antes desta data nao sao cobradas (pergunta do cadastro, 31/10/2026).
   */
  chargesFrom?: DateISO;
  billingStrategy?: StudentBillingStrategy; // Estratégia de cobrança inicial: proporcional ou ciclo completo
  cyclePaymentTiming?: StudentCyclePaymentTiming; // 'prepaid' (antes do período) ou 'postpaid' (depois do uso)
  dueDay?: number; // 1 a 31 (dia preferencial de vencimento da mensalidade)
  discount?: StudentDiscount;
  membershipStatus?: MembershipStatus;
  progressions?: Record<Id, StudentModalityProgression>;
  /** Consentimento LGPD para alunos menores de 18 anos (Art. 14 da Lei 13.709/2018). */
  minorConsentStatus?: MinorConsentStatus;
  minorConsentAt?: DateTimeISO;
  minorConsentBy?: string;
  minorConsentEvidence?: Record<string, unknown>;
  /**
   * Autorizacao para mensagens pelo WhatsApp do espaco (12/11/2026, doc
   * product/27 M1 e M2). Sem `granted`, o envio oficial (automatico ou pela
   * API) nao sai; o assistido continua. Data e autor sao do servidor.
   */
  whatsappConsentStatus?: WhatsAppConsentStatus;
  whatsappConsentAt?: DateTimeISO;
  whatsappConsentBy?: string;
  /** Veio do cadastro pelo link (doc product/34): marca "Pelo link" e aviso no sino. So o servidor grava. */
  signupSource?: "link";
  status: RecordStatus;
  createdAt: DateTimeISO;
  updatedAt: DateTimeISO;
}

export interface CreateClientInitialCharge {
  amountCents: number;
  dueDate: DateISO;
  periodStart?: DateISO;
  periodEnd?: DateISO;
  isProrated?: boolean;
  proratedDays?: number;
}

export type CreateClient = Omit<Client, "id" | "createdAt" | "updatedAt" | TenantScopeFields> & {
  initialCharge?: CreateClientInitialCharge;
};
export type UpdateClient = Partial<CreateClient> & {
  /**
   * Ao pausar a assinatura: cancela tambem a mensalidade em aberto do periodo
   * em curso (a escolha do dono na confirmacao). Nao e gravado no cadastro.
   */
  cancelCurrentMembershipCharge?: boolean;
};

/**
 * Aluno nos seletores (matricula, cobranca avulsa, evento, aniversarios): so o
 * que a escolha mostra (12/11/2026). Sem CPF, endereco, responsaveis nem
 * historico de evolucao, que a lista completa levava para o navegador.
 */
export interface ClientOption {
  id: Id;
  name: string;
  phone?: string;
  birthDate?: DateISO;
  planId?: Id;
  /** Bolsista: nao paga mensalidade nem matricula do jeito comum. */
  scholarship?: boolean;
  status: RecordStatus;
}

export interface ClientFilter extends PaginationParams {
  search?: string; // nome ou telefone
  status?: RecordStatus;
  planId?: Id;
  membershipStatus?: MembershipStatus;
  /** Aula experimental (09/11/2026): quem ainda nao voltou e quem virou aluno. */
  trial?: TrialStage;
  /** Visitante (11/11/2026, doc product/29): so inscricao em evento, sem matricula, plano ou pacote. */
  visitor?: boolean;
  /** Aluno em risco (doc product/35, Pro): 2 sinais ou mais, ou sumiu. */
  risk?: boolean;
  /** Ex-aluno para chamar de volta (doc product/36, Pro): saiu entre 30 e 180 dias. */
  former?: boolean;
}

/** Ex-aluno para chamar de volta (doc product/36, 28/12/2026). */
export interface FormerStudentView {
  studentId: Id;
  /** Dia em que a ultima matricula foi encerrada. */
  leftOn: DateISO;
  daysAway: number;
  /** Motivo da saida, quando a equipe escreveu. */
  reason?: string;
}

/** Sinais de aluno em risco (doc product/35, 26/12/2026). */
export type StudentRiskSignal = "missing" | "attendance_drop" | "absence_streak" | "overdue" | "package_ended";

export interface StudentRiskView {
  studentId: Id;
  signals: StudentRiskSignal[];
  /** Dias desde a ultima presenca, quando sumiu. */
  daysAway?: number;
}

/**
 * Aula experimental e conversao (09/11/2026): nada e gravado no aluno, tudo sai
 * das reservas `trial`, das matriculas, do plano e dos pacotes
 * (`@gestarahub/core/trials`).
 */
export type TrialStage = "none" | "trial" | "converted";
export type TrialConversionBy = "enrollment" | "plan" | "package";

export interface TrialOutcome {
  stage: TrialStage;
  trialCount: number;
  firstTrialAt?: DateISO;
  lastTrialAt?: DateISO;
  daysSinceTrial?: number;
  convertedAt?: DateISO;
  convertedBy?: TrialConversionBy;
  daysToConvert?: number;
}

/** Aluno que fez aula experimental (lista, filtro, lembrete e relatorio). */
export interface TrialStudentView extends TrialOutcome {
  studentId: Id;
  studentName: string;
  phone?: string;
  /** Turmas das experimentais, para a lista ("Jiu-Jitsu Manhã"). */
  classGroupNames: string[];
}


