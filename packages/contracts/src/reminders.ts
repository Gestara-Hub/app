import type { ChargeView } from "./billing";
import type { ProgressionTrackStyle } from "./category";
import type { AbsenceStreakView } from "./class";
import type { FormerStudentView, StudentRiskView } from "./client";
import type { DateISO, DateTimeISO, Id, TimeISO } from "./common";
import type { ExpiringPersonDocument } from "./person-document";
import type { MessageTrigger } from "./communication";
import type { StudentPackageView } from "./package";
import type { TrialStudentView } from "./client";

/**
 * Dados dos lembretes (doc product/25): uma leitura no servidor com tudo de
 * que o motor de lembretes precisa. A regra (o que lembrar, prioridade, o que
 * ja foi feito) e pura, no app (`features/communication/reminders.ts`).
 * Respeita o perfil: sem permissao de cobranca, sem cobrancas e pacotes; o
 * professor so ve os alunos das turmas dele.
 */

export interface ReminderStudent {
  id: Id;
  name: string;
  phone?: string;
  /** Aluno menor: o responsavel que recebe a cobranca no lugar dele (nome e telefone). */
  guardian?: { name: string; phone: string };
  birthDate?: DateISO;
  createdAt: DateTimeISO;
}

/** Mensagem ja aberta no WhatsApp ou enviada (o que tira o lembrete). */
export interface ReminderLog {
  trigger: MessageTrigger;
  clientId?: Id;
  chargeId?: Id;
  sentAt: DateTimeISO;
}

/** Avanco de nivel registrado nos ultimos 14 dias (para o "Parabéns pelo avanço"). */
export interface ReminderPromotion {
  studentId: Id;
  modalityId: Id;
  modalityName: string;
  levelName: string;
  subLevel: number;
  trackStyle: ProgressionTrackStyle;
  lastAdvancedAt: DateISO;
}

export interface ReminderTemplate {
  trigger: MessageTrigger;
  enabled: boolean;
  /** Dias em relacao ao vencimento (negativo: antes). */
  daysOffset: number;
}

/** Aula de turma ou dia de evento de ontem sem nenhuma marcacao (doc product/25, "Resolver no sistema"). */
export interface ReminderOpenRollCall {
  /** Id da aula (`turma~data~inicio`) ou do dia do evento. */
  id: Id;
  kind: "class" | "event";
  title: string;
  date: DateISO;
  start: TimeISO;
  end: TimeISO;
  /** Alunos esperados (matriculados na data ou inscritos no dia). */
  studentsCount: number;
  href: string;
}

/** Evento terminado com presentes ainda sem certificado (Pro). */
export interface ReminderEventSignups {
  eventId: Id;
  eventName: string;
  /** `new_signups`: inscricoes pelo link nas ultimas 48 h; `spot_open`: vaga livre com gente na espera. */
  kind: "new_signups" | "spot_open";
  count: number;
  /** Muda quando chega inscricao nova (o sino pulsa de novo). */
  marker: string;
  href: string;
}

/** Aluno cadastrado pelo link nas ultimas 48 h (doc product/34): completar turma e plano. */
export interface ReminderSignupLinkStudent {
  studentId: Id;
  /** Outro aluno ativo com o mesmo WhatsApp (o aluno ou o responsavel): pode ser repetido. */
  possibleDuplicateOf?: string;
}

export interface ReminderEventCertificates {
  eventId: Id;
  eventName: string;
  presentTotal: number;
  presentWithout: number;
  href: string;
}

/** Dia de evento amanha com os inscritos que o cobrem (doc product/25, "Falar com alguem"). */
export interface ReminderEventTomorrow {
  sessionId: Id;
  eventId: Id;
  eventName: string;
  date: DateISO;
  start: TimeISO;
  end: TimeISO;
  /** Inscritos confirmados no dia (alunos ativos visiveis a quem le). */
  studentIds: Id[];
}

/** Visitante: so fez evento (nenhuma matricula, plano ou pacote) e o evento terminou. */
export interface ReminderVisitor {
  studentId: Id;
  eventName: string;
  /** Ultimo dia do evento mais recente. */
  endedOn: DateISO;
}

/** Aluno de curso que termina em breve e nao tem outra turma, plano ou pacote. */
export interface ReminderCourseEnding {
  studentId: Id;
  classGroupId: Id;
  className: string;
  endDate: DateISO;
}

/**
 * Feriado sugerido nos proximos 7 dias com aula marcada e o espaco ainda aberto
 * na data (doc product/32, 19/12/2026): "fechar ou manter?". So quem gerencia turmas.
 */
export interface ReminderHoliday {
  date: DateISO;
  name: string;
  /** Aulas que acontecem na data hoje (sem as ja canceladas). */
  sessionsCount: number;
}

/** Ex-aluno para chamar de volta: com nome e contato, porque pode estar inativo. */
export interface ReminderFormerStudent extends FormerStudentView {
  name: string;
  phone?: string;
  guardian?: { name: string; phone: string };
}

/** Convite da pesquisa ainda sem envio (modo assistido, doc product/37). */
export interface ReminderSurveyInvite {
  surveyId: Id;
  studentId: Id;
  studentName: string;
  code: string;
  createdAt: DateTimeISO;
  expiresAt: DateTimeISO;
  phone?: string;
  /** Aluno menor: vai para o responsavel. */
  guardian?: { name: string; phone: string };
  /** Ja saiu mensagem da pesquisa para ele nesta rodada. */
  sentAt?: DateTimeISO;
}

/** Nota de 0 a 6 na pesquisa, para a equipe conversar (doc product/37). */
export interface ReminderLowScore {
  surveyId: Id;
  studentId: Id;
  studentName: string;
  score: number;
  comment?: string;
  answeredAt: DateTimeISO;
  phone?: string;
  guardian?: { name: string; phone: string };
  /** Primeira mensagem para o aluno depois da resposta. */
  contactedAt?: DateTimeISO;
}

export interface ReminderSources {
  /** Quem le pode ver cobrancas (senao, `charges` e `packages` vem vazios). */
  canBilling: boolean;
  /** Alunos ativos (do professor: so das turmas dele). */
  students: ReminderStudent[];
  /** Cobrancas em aberto (sem aula avulsa) e pagas nos ultimos 7 dias. */
  charges: ChargeView[];
  packages: StudentPackageView[];
  absenceStreaks: AbsenceStreakView[];
  promotions: ReminderPromotion[];
  /** Alunos que fizeram aula experimental e ainda nao voltaram (09/11/2026). */
  trials: TrialStudentView[];
  /** Mensagens dos ultimos 60 dias, so dos tipos que tem lembrete. */
  logs: ReminderLog[];
  templates: ReminderTemplate[];
  // --- Resolver no sistema (09/11/2026): tarefas internas, sem WhatsApp ---
  /** Chamadas de ontem em aberto (o professor: so as dele). */
  openRollCalls: ReminderOpenRollCall[];
  /** Documentos da ficha vencendo ou vencidos (quem ve os alunos ou a equipe). */
  documents: ExpiringPersonDocument[];
  /** Eventos terminados com presentes sem certificado (so com o recurso `certificates`). */
  eventCertificates: ReminderEventCertificates[];
  /** Inscricoes novas pelo link e vaga aberta com gente na espera (doc product/29, 12/11/2026). */
  eventSignups?: ReminderEventSignups[];
  /** Alunos em risco (doc product/35, Pro): 2 sinais ou mais, ou sumiu. */
  atRiskStudents?: StudentRiskView[];
  /** Ex-alunos para chamar de volta (doc product/36, Pro), com o contato (podem estar inativos). */
  formerStudents?: ReminderFormerStudent[];
  /** Pesquisa de satisfacao (doc product/37): convites a enviar e notas baixas (proprietario e gerente). */
  surveyInvites?: ReminderSurveyInvite[];
  lowScores?: ReminderLowScore[];
  /** Cadastros novos pelo link (doc product/34, 26/12/2026). */
  signupLinkStudents?: ReminderSignupLinkStudent[];
  /** Feriados chegando com aula marcada (so quem gerencia turmas). */
  holidays?: ReminderHoliday[];
  // --- Falar com alguem (09/11/2026, fase 3) ---
  eventsTomorrow: ReminderEventTomorrow[];
  visitors: ReminderVisitor[];
  coursesEnding: ReminderCourseEnding[];
  /**
   * Alunos que passaram da idade do nivel atual numa modalidade em que estao
   * matriculados (11/11/2026). So os ids: o sino conta sem baixar os alunos.
   */
  levelChanges: ReminderLevelChange[];
}

/**
 * Resumo do sino (12/11/2026): o servidor monta os lembretes e devolve so o
 * numero e as chaves que fazem o sino pulsar. A lista inteira (~35 KB) vem so
 * ao abrir o sino ou no Painel.
 */
export interface ReminderSummary {
  /** Pendencias dos lembretes (sem os adiados). */
  pending: number;
  /** Alunos com troca de nivel pela idade. */
  levelChanges: number;
  /** Itens de atencao ou urgencia ainda pendentes (o sino pulsa com os novos). */
  attentionKeys: string[];
}

export interface ReminderLevelChange {
  studentId: Id;
  modalityId: Id;
}
