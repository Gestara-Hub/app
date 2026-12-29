import type { DateISO, DateTimeISO, Id } from "./common";
import type { WhatsAppConsentStatus } from "./client";
import type { PaginatedResult, PaginationParams } from "./pagination";

/**
 * WhatsApp sempre com o numero do proprio espaco (docs/product/13, secao 5).
 * - `assisted` (gratis): o botao abre o WhatsApp do aparelho com a mensagem
 *   pronta (`wa.me`); a pessoa so toca em enviar.
 * - `official` (Pro, recurso `messaging`): o numero do espaco conectado a API
 *   oficial da Meta; o sistema envia sozinho.
 */
export type WhatsAppSendMode = "assisted" | "official";

/** Conexao do numero do espaco com a API oficial da Meta. */
export type WhatsAppOfficialStatus = "not_connected" | "pending" | "connected";

/** Envio de mensagens iniciadas pelo espaco, segundo a Meta (`health_status`). */
export type WhatsAppMetaSendState = "available" | "limited" | "blocked";

/** Situacao do nome exibido do numero na Meta (`name_status`). */
export type WhatsAppMetaNameStatus = "approved" | "pending_review" | "declined" | "other";

/** Qualidade do numero na Meta (`quality_rating`). */
export type WhatsAppMetaQuality = "green" | "yellow" | "red" | "unknown";

/** Um problema apontado pela Meta, ja em portugues. */
export interface WhatsAppMetaIssue {
  code: number;
  text: string;
  /** Falta ou falha da forma de pagamento da conta do WhatsApp na Meta. */
  payment: boolean;
  /** Texto da propria Meta (`error_description`, em ingles), para codigos sem documentacao. */
  metaDescription?: string;
  /** Solucao sugerida pela Meta (`possible_solution`, em ingles). */
  metaSolution?: string;
}

/**
 * Situacao do numero e da conta do WhatsApp do espaco na Meta (17/11/2026, doc
 * technical/07 §1.6): consultada ao conectar, de hora em hora pela rotina e no
 * botao "Atualizar" da Conexao.
 */
export interface WhatsAppMetaHealth {
  checkedAt: DateTimeISO;
  sendState: WhatsAppMetaSendState;
  /** A Meta bloqueia as mensagens iniciadas pelo espaco por falta de pagamento. */
  paymentBlocked: boolean;
  nameStatus?: WhatsAppMetaNameStatus;
  quality?: WhatsAppMetaQuality;
  /** Conversas iniciadas pelo espaco por dia (`messaging_limit_tier`); sem limite = null. */
  dailyLimit?: number | null;
  issues: WhatsAppMetaIssue[];
  /** Faturamento da conta do WhatsApp na Meta ("Ver faturamento"), link do painel admin + id da conta. */
  billingHubUrl?: string;
  /** Modelos da conta no WhatsApp Manager (situacao de cada um na hora), link do painel admin + id da conta. */
  templatesUrl?: string;
  /** Onde fazer a verificacao da empresa na Meta (Central de seguranca do portfolio), quando a Meta pede. */
  verificationUrl?: string;
  /** Onde cadastrar o cartao da conta do WhatsApp deste espaco (modelo do painel admin + id da conta). */
  billingUrl?: string;
}

export interface WhatsAppConnection {
  organizationId: Id;
  officialStatus: WhatsAppOfficialStatus;
  /** Numero do espaco (so digitos, com DDI). */
  phoneNumber?: string;
  /** Nome exibido no WhatsApp (aprovado pela Meta). */
  displayName?: string;
  connectedAt?: DateTimeISO;
  /** Janela em que o envio automatico pode sair. */
  allowedSendHours: {
    start: string;
    end: string;
  };
  /**
   * @deprecated Franquia mensal do envio automatico, sem uso desde 17/11/2026:
   * o espaco paga a Meta direto pela propria conta do WhatsApp (doc
   * technical/07 §1.5). Fica so porque a coluna `monthly_quota` e obrigatoria.
   */
  monthlyQuota: {
    used: number;
    included: number;
    cycleStart?: string;
  };
  /** Situacao na Meta (so com o numero conectado e consultado). */
  metaHealth?: WhatsAppMetaHealth;
}

/** Leitura da conexao com o modo em uso (Pro e conectado = oficial). */
export interface WhatsAppConnectionView extends WhatsAppConnection {
  mode: WhatsAppSendMode;
  /** O plano tem envio automatico (recurso `messaging`). */
  canUseOfficial: boolean;
  /**
   * O envio automatico pode ser ligado neste ambiente. Em producao, so com o
   * cadastro guiado da Meta configurado: cada espaco conecta o proprio numero
   * (doc technical/07 §1.1); nada sai pelo numero da plataforma.
   */
  officialAvailable: boolean;
}

/**
 * Como o numero entrou na API oficial pelo cadastro guiado da Meta:
 * `cloud` (numero novo, so na API, registrado com PIN) ou `coexistence`
 * (o espaco segue usando o app WhatsApp Business no mesmo numero).
 */
export type WhatsAppOnboarding = "cloud" | "coexistence";

/** O que o cadastro guiado da Meta devolve ao conectar o numero do espaco. */
export interface ConnectOfficialWhatsAppPayload {
  /** Codigo de uso unico que o servidor troca pelo token do espaco. */
  code?: string;
  phoneNumberId?: string;
  wabaId?: string;
  businessId?: string;
  onboarding?: WhatsAppOnboarding;
}

export type MessageTrigger =
  | "billing_before_due"
  | "billing_due_date"
  | "billing_after_due"
  | "billing_critical"
  | "welcome_student"
  | "absence_alert"
  | "birthday_greeting"
  /** Cobranca avulsa, parcela de curso ou compra de pacote (doc 20, fase D). */
  | "charge_reminder"
  /** Pacote de aulas na ultima aula, perto de vencer ou vencido ha pouco. */
  | "package_ending"
  /**
   * Modelos so de envio manual (sem automatico): sugeridos na mensagem para o
   * aluno. Pagamento recebido e avanco aparecem pela situacao dele; os avisos
   * (aula cancelada, mudanca de horario, feriado) sempre.
   */
  | "payment_received"
  | "level_up"
  /** Aluno experimental que nao voltou: chamar de volta (09/11/2026). */
  | "trial_follow_up"
  /** Ex-aluno que saiu ha 30 a 180 dias: chamar de volta (doc product/36). */
  | "win_back"
  /** Pesquisa de satisfacao: o link da resposta (doc product/37). */
  | "satisfaction_survey"
  /** Inscrito num evento que acontece amanha (doc product/29 e 25, 09/11/2026). */
  | "event_reminder"
  | "class_canceled"
  | "schedule_change"
  | "holiday_notice"
  | "manual_broadcast";

export type MessageCategory = "billing" | "retention" | "administrative";

export type MetaTemplateStatus = "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED";

export interface MetaTemplateInfo {
  name: string;
  status: MetaTemplateStatus;
  category: string;
  id: string;
  language?: string;
  rejectionReason?: string;
}

export interface MessageTemplate {
  id: Id;
  organizationId: Id;
  trigger: MessageTrigger;
  category: MessageCategory;
  title: string;
  description: string;
  enabled: boolean;
  sendHour: string;
  daysOffset: number;
  content: string;
  availableVariables: string[];
  /** Situacao do modelo na conta do WhatsApp do espaco (doc technical/07 §1.4). */
  metaStatus?: MetaTemplateStatus;
  metaTemplateName?: string;
  /** Id do modelo na Meta (para editar o texto). */
  metaTemplateId?: string;
  /** Texto enviado a Meta, com as variaveis do GestaraHub; o envio usa o mesmo. */
  metaBody?: string;
  metaRejectionReason?: string;
  updatedAt: DateTimeISO;
}

/** `opened`: envio assistido, o WhatsApp foi aberto com o texto (o envio em si nao e confirmado). */
export type MessageLogStatus = "opened" | "queued" | "sent" | "delivered" | "read" | "failed";

export interface MessageLog {
  id: Id;
  organizationId: Id;
  recipientName: string;
  recipientPhone: string;
  trigger: MessageTrigger;
  category: MessageCategory;
  content: string;
  status: MessageLogStatus;
  /** Aluno e cobranca ligados a mensagem (para medir o que foi recuperado). */
  clientId?: Id;
  chargeId?: Id;
  sentAt: DateTimeISO;
  readAt?: DateTimeISO;
  errorReason?: string;
  /**
   * Modelo aprovado da Meta usado no envio oficial (nome, idioma e variaveis
   * em ordem). Sem ele, o envio oficial e texto livre: so na janela de 24
   * horas da ultima mensagem do aluno (doc technical/07 §3.3).
   */
  metaTemplate?: MetaTemplateSend;
  /** Saiu sozinha pela rotina automatica (cartao "O Pro trabalhou por voce"). */
  automatic?: boolean;
}

/** Envio por modelo aprovado: as variaveis seguem a ordem em que aparecem no texto. */
export interface MetaTemplateSend {
  name: string;
  language: string;
  params: string[];
  /** Final do endereco do botao "Pagar agora" (modelos de cobranca da biblioteca da Meta). */
  buttonUrlSuffix?: string;
}

export interface CommunicationMetrics {
  mode: WhatsAppSendMode;
  /** Mensagens do mes: abertas no WhatsApp (assistido) ou enviadas (oficial). */
  messagesThisMonth: number;
  /** So no oficial; `null` sem envios no mes. */
  deliveryRate: number | null;
  readRate: number | null;
  /** Quantidade absoluta de envios considerados nas taxas do mes (oficial). */
  sentCount?: number;
  /** Mensagens entregues ou lidas no mes (oficial). */
  deliveredCount?: number;
  /** Mensagens lidas no mes (oficial). */
  readCount?: number;
  /** Mensagens com falha no mes atual. */
  failedCount?: number;
  /** Mensagens na fila ou enviadas aguardando confirmacao de entrega no mes. */
  inProgressCount?: number;
  /** Mensalidades pagas no mes depois de um lembrete pelo WhatsApp. */
  recoveredAmountCents: number;
  activeAutomationsCount: number;
}

/**
 * Cartao "O Pro trabalhou por voce" do Inicio (doc product/25, 26/12/2026):
 * so numeros reais do mes, contando so as mensagens automaticas.
 */
export interface ProImpactSummary {
  /** Mes no fuso do espaco ("2026-12"). */
  month: string;
  /** O espaco tem o envio automatico (Pro com o WhatsApp oficial conectado). */
  automationOn: boolean;
  /** Mensagens automaticas do mes que nao falharam. */
  automaticMessages: number;
  /** Cobrancas pagas no mes depois de um lembrete automatico ligado a elas. */
  recoveredAmountCents: number;
  /** Alunos com presenca em ate 14 dias depois do "Sentimos sua falta" automatico. */
  studentsBack: number;
  /** Alunos que compraram pacote em ate 14 dias depois do "Pacote acabando" automatico. */
  packagesRenewed: number;
  /** Sem o automatico: lembretes que a equipe mandou a mao no mes e que no Pro sairiam sozinhos. */
  wouldBeAutomatic: number;
}

export interface SendMessagePayload {
  recipientName: string;
  recipientPhone: string;
  content: string;
  trigger?: MessageTrigger;
  clientId?: Id;
  chargeId?: Id;
  /**
   * Valores das variaveis do modelo (sem chaves: `aluno`, `valor`...). No
   * oficial, com o texto igual ao do modelo, a mensagem sai pelo modelo
   * aprovado da Meta; texto editado sai como texto livre.
   */
  variables?: Record<string, string | undefined>;
}

export interface UpdateTemplatePayload {
  id: Id;
  enabled?: boolean;
  sendHour?: string;
  daysOffset?: number;
  content?: string;
}

export interface UpdateConnectionSettingsPayload {
  allowedSendHours?: {
    start: string;
    end: string;
  };
}

/** Tipo da mensagem no filtro do historico (agrupa gatilhos e categorias). */
export type MessageLogKind = "all" | "billing" | "retention" | "notices" | "manual";

export interface MessageLogFilter extends PaginationParams {
  trigger?: string;
  status?: string;
  search?: string;
  clientId?: Id;
  kind?: MessageLogKind;
  dateFrom?: DateISO;
  dateTo?: DateISO;
  /** Mensagens para este telefone sem aluno ligado (um grupo do historico sem aluno). */
  unlinkedPhone?: string;
}

/**
 * Historico agrupado por aluno (10/12/2026, doc product/25): um aluno, ou um
 * telefone sem aluno ligado, com o resumo das mensagens que passam nos filtros.
 */
export interface MessageLogGroup {
  /** `client:<id>` ou `phone:<digitos>`. */
  key: string;
  clientId?: Id;
  /** Telefone do grupo sem aluno ligado. */
  unlinkedPhone?: string;
  recipientName: string;
  /** Telefone da mensagem mais recente. */
  recipientPhone: string;
  messageCount: number;
  failedCount: number;
  lastSentAt: DateTimeISO;
}

export interface MessageLogGroupPage extends PaginatedResult<MessageLogGroup> {
  /** Mensagens somadas de todos os grupos (todas as paginas). */
  totalMessages: number;
}

/** Aluno elegivel no compositor de nova mensagem (dados minimos + autorizacao de WhatsApp). */
export interface MessageRecipientOption {
  id: Id;
  name: string;
  phone?: string;
  whatsappConsentStatus?: WhatsAppConsentStatus;
}

/** Turma ativa com alunos matriculados para selecao rapida em "Nova mensagem". */
export interface MessageClassGroupOption {
  id: Id;
  name: string;
  studentIds: Id[];
}

/** Contexto do compositor de "Nova mensagem" e resumo de autorizacoes do espaco. */
export interface MessageComposerContext {
  recipients: MessageRecipientOption[];
  classGroups: MessageClassGroupOption[];
  activeStudentsCount: number;
  consentedCount: number;
  missingConsentCount: number;
  revokedConsentCount: number;
}
