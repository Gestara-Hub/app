import type { FileAttachment } from "./attachment";
import type { DateISO, DateTimeISO, Id, RecordStatus, TenantScopeFields } from "./common";
import type { ChargePaidVia } from "./finance";
import type { PaginationParams } from "./pagination";

/**
 * Billing & plans (financial). Record/status only, no payment gateway.
 * Membership charges follow the organization's billing rules (prepaid or
 * postpaid, prorated or full cycle), computed by @gestarahub/core/billing.
 * Paused/canceled memberships generate no charge; drop-in = drop-in charge;
 * extra = one-off charge (fee, material, event), optionally in installments;
 * course = installment of a closed-price course, created by the enrollment;
 * package = installment of a lesson package sold to the student.
 */

/** Plan periodicity: monthly, biweekly, or weekly (recurring memberships). */
export type PlanPeriod = "monthly" | "biweekly" | "weekly";

/** Access or membership plan. */
export interface Plan {
  id: Id;
  organizationId: Id;
  name: string;
  priceCents: number;
  period: PlanPeriod;
  status: RecordStatus;
  createdAt: DateTimeISO;
  updatedAt: DateTimeISO;
}

export type CreatePlan = Omit<Plan, "id" | "createdAt" | "updatedAt" | TenantScopeFields>;
export type UpdatePlan = Partial<CreatePlan>;

export interface PlanFilter {
  search?: string;
  period?: PlanPeriod;
  status?: RecordStatus;
}

/**
 * Student charge: recurring membership, single drop-in session or extra
 * (one-off charge such as enrollment fee, material, uniform, exam or event)
 * or course (installment of a closed-price course, created at enrollment)
 * or package (installment of a lesson package sold to the student).
 */
/** `event`: inscricao em evento ou seminario (doc product/29). */
export type ChargeKind = "membership" | "dropin" | "extra" | "course" | "package" | "event";
/**
 * `waived` = isento (bolsa integral): R$ 0, nunca pendente nem em atraso.
 * `refunded` = devolvida e encerrada (26/11/2026, doc product/15 "Devolução de
 * pagamento"): o pagamento voltou para o aluno e ele nao deve mais nada.
 */
export type ChargeStatus = "pending" | "paid" | "overdue" | "canceled" | "waived" | "refunded";
export type PaymentMethod = "cash" | "pix" | "card" | "other";
/**
 * Quem cancelou: "user" (acao manual, pode ser reaberta) ou "system" (troca de
 * plano/regra, inativacao, saida da aula; nao pode ser reaberta).
 */
export type ChargeCanceledBy = "system" | "user";

/** O que fazer com a cobranca ao devolver: reabrir para pagar de outra forma ou encerrar. */
export type ChargeRefundOutcome = "reopened" | "closed";

/**
 * Uma devolucao do pagamento da cobranca (doc product/15, "Devolução de
 * pagamento"). Guarda o pagamento devolvido (quando, como) e o que foi decidido.
 */
export interface ChargeRefund {
  id: Id;
  /** Quando a devolucao foi registrada. */
  refundedAt: DateTimeISO;
  /** Dia em que o dinheiro voltou para o aluno (fora do app; online = o dia do pedido). */
  refundedOn: DateISO;
  amountCents: number;
  /** `online`: estorno pelo parceiro (Asaas); `manual`: devolvido fora do app, so registrado. */
  via: "online" | "manual";
  /** Devolucao fora do app: como o dinheiro voltou. */
  method?: PaymentMethod;
  /** Estorno online: o pagamento do parceiro devolvido. */
  onlinePaymentId?: Id;
  /** O pagamento devolvido: quando e como tinha sido pago. */
  paidAt?: DateTimeISO;
  paidMethod?: PaymentMethod;
  paidVia?: ChargePaidVia;
  /** Comprovantes do pagamento devolvido (saem da cobranca, ficam aqui). */
  paidReceipts?: FileAttachment[];
  /** Codigo da transacao do pagamento devolvido (sai da cobranca, fica aqui). */
  paidTransactionCode?: string;
  /** Comprovantes da devolucao (fora do app). */
  receipts?: FileAttachment[];
  outcome: ChargeRefundOutcome;
  reason?: string;
}

/** Devolver o pagamento de uma cobranca paga (servico `refundCharge`). */
export interface RefundChargeInput {
  chargeId: Id;
  outcome: ChargeRefundOutcome;
  reason?: string;
  /** Fora do app: dia (padrao hoje), forma e comprovantes da devolucao. */
  refundedOn?: DateISO;
  method?: PaymentMethod;
  receipts?: FileAttachment[];
}

export interface Charge {
  id: Id;
  organizationId: Id;
  unitId?: Id; // unidade onde a cobranca nasceu (relatorios por unidade); ausente em dados antigos
  studentId: Id;
  kind: ChargeKind;
  planId?: Id; // membership
  classGroupId?: Id;
  competence?: string; // "YYYY-MM" of the due date (membership)
  periodStart?: DateISO; // usage period this membership charge pays for
  periodEnd?: DateISO;
  sessionId?: Id; // dropin (reserved session)
  dueDate: DateISO;
  amountCents: number;
  status: ChargeStatus;
  paidAt?: DateTimeISO;
  method?: PaymentMethod;
  /** Como foi paga (ausente em dados antigos = manual). */
  paidVia?: ChargePaidVia;
  /** Comprovantes anexados ao registrar o pagamento manual. */
  attachments?: FileAttachment[];
  /**
   * Pagamento manual: codigo do comprovante impresso (NSU ou autorizacao da
   * maquininha do espaco, ID do Pix), para achar no extrato (07/12/2026).
   */
  transactionCode?: string;
  canceledBy?: ChargeCanceledBy; // so quando status = "canceled"; ausente em dados antigos
  /** Motivo do cancelamento manual (texto livre, ex.: "Plano errado"). */
  cancelReason?: string;
  /** Devolucoes do pagamento (doc product/15, "Estorno de pagamento"), da mais antiga para a mais nova. */
  refunds?: ChargeRefund[];
  /**
   * Cancelada pelo sistema porque outra cobranca tomou o lugar (troca de plano,
   * regra, desconto ou bolsa). Mostrada como "Substituída", fora do total de
   * canceladas (nao e dinheiro perdido) e oculta da lista por padrao.
   */
  replaced?: boolean;
  /** Bolsa aplicada nesta mensalidade (100 = integral). */
  scholarshipPercent?: number;
  /** Valor sem desconto/bolsa (base para "bolsas concedidas"). So com bolsa. */
  listAmountCents?: number;
  /** Extra charge: what is being charged ("Taxa de matrícula", "Kimono"). Course: the class name. Package: the package name. */
  description?: string;
  /** Extra, course or package in installments: shared by every installment of the same purchase. */
  installmentGroupId?: Id;
  /** Course installment: the enrollment that created it. */
  enrollmentId?: Id;
  /** Package installment: the student package that created it. */
  studentPackageId?: Id;
  /** Event (doc product/29): the event and the registration that created it. Per-day charge: `sessionId` = the event day. */
  eventId?: Id;
  eventRegistrationId?: Id;
  /** Position in the competence (membership) or installment number (extra/course/package, "2 de 3"). */
  cycleIndex?: number;
  cycleTotal?: number;
  isProrated?: boolean;
  proratedDays?: number;
  notes?: string;
  createdAt: DateTimeISO;
  updatedAt: DateTimeISO;
}

/**
 * Pagamento registrado a mao (cobranca, lancamento, professor): o dia em que o
 * dinheiro entrou (data local; ausente = hoje, nunca no futuro) e os comprovantes.
 */
export interface ManualPaymentDetails {
  paidOn?: DateISO;
  receipts?: FileAttachment[];
  /** Codigo do comprovante (NSU ou autorizacao da maquininha, ID do Pix). */
  transactionCode?: string;
}

/** Tamanho maximo do codigo da transacao (coluna `charges.transaction_code`). */
export const TRANSACTION_CODE_MAX_LENGTH = 60;

/**
 * New extra charge (cobranca avulsa). `totalCents` is split into
 * `installments` monthly charges (1 to 12) starting at `firstDueDate`.
 * Tenant fields are stamped by the service.
 */
export interface CreateExtraCharge {
  studentId: Id;
  description: string;
  totalCents: number;
  firstDueDate: DateISO;
  installments: number;
}

export interface ChargeFilter extends PaginationParams {
  competence?: string;
  kind?: ChargeKind;
  status?: ChargeStatus;
  studentId?: Id;
  /** Parcelas das inscricoes de um evento (doc product/29). */
  eventId?: Id;
}

export interface ChargeView extends Charge {
  studentName: string;
  /**
   * Paga e ja contada no pagamento fechado de um professor: competencia
   * ("YYYY-MM") desse fechamento. Desfazer o pagamento nao muda o valor fechado.
   */
  teacherPayClosedIn?: string;
  /** Telefone do aluno (lembrete pelo WhatsApp). */
  studentPhone?: string;
  /** Assinatura do aluno pausada (a linha leva o selo "Trancado"). */
  studentPaused?: boolean;
  /** Aluno menor com responsavel: a cobranca vai para o telefone dele, falando do aluno. */
  guardianContact?: { name: string; phone: string };
  planName?: string;
  planPeriod?: PlanPeriod;
  className?: string;
  /** Pix ou link em aberto ja aberto pelo aluno na pagina publica (/p/<codigo>). */
  onlineOpenedAt?: string;
  /**
   * Codigo de pagamento online em aberto e valido (26/11/2026): a linha da
   * cobranca mostra "Pix gerado" ou "Link gerado" sem abrir o "Cobrar online".
   */
  onlineAwaitingMethod?: "pix" | "link" | "boleto" | "choice";
  /** Ultima mensagem de WhatsApp enviada para a cobranca (data/hora ISO). */
  lastMessageSentAt?: string;
  /** Gatilho do envio (ex: "billing_due_date", "billing_before_due"). */
  lastMessageTrigger?: string;
  /** Status da mensagem (ex: "delivered", "sent", "read", "opened", "failed"). */
  lastMessageStatus?: string;
}

// Backward compatibility aliases during transition
export type Plano = Plan;
export type CreatePlano = CreatePlan;
export type UpdatePlano = UpdatePlan;
export type PlanoFilter = PlanFilter;
export type CobrancaKind = ChargeKind;
export type CobrancaStatus = ChargeStatus;
export type Cobranca = Charge;
export type CobrancaFilter = ChargeFilter;
export type CobrancaView = ChargeView;
