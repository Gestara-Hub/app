import type { ClassBillingMode, Client, LessonPackage, OrganizationSettings, PlanPeriod } from "@gestarahub/contracts";
import { MAX_INSTALLMENTS } from "@gestarahub/core/billing";
import { dateInSpace } from "@gestarahub/core/date";
import { plural } from "@gestarahub/core/format";
import { format, parseISO } from "date-fns";
import type { SegmentedChoiceOption } from "@/components/form";
import { defaultPaymentMode, type ClientFormValues } from "../client-schema";

// Opcoes fixas e valores iniciais do cadastro do aluno (saiu de client-form.tsx, que passava de 2.300 linhas).

/** Teto da 1a cobranca (R$ 100.000,00): evita valor digitado errado. */
export const MAX_FIRST_CHARGE_CENTS = 10_000_000;

export const MEMBERSHIP_STATUS_OPTIONS = [
  { value: "active", label: "Ativa (treinando normalmente)" },
  { value: "paused", label: "Trancada / Pausada (não gera cobrança)" },
  { value: "canceled", label: "Cancelada (desistente/saída)" },
];

export const PERIOD_SUFFIX: Record<PlanPeriod, string> = {
  monthly: "mês",
  biweekly: "quinzena",
  weekly: "semana",
};

export const STRATEGY_LABEL = { prorated: "Proporcional", full_cycle: "Mês cheio" } as const;
export const TIMING_LABEL = { prepaid: "Antecipado", postpaid: "Depois do uso" } as const;


export const PAYMENT_MODE_OPTIONS: SegmentedChoiceOption[] = [
  { value: "membership", label: "Paga mensalidade", description: "Plano e desconto opcional" },
  { value: "package", label: "Pacote de aulas", description: "Compra um número de aulas" },
  { value: "scholarship", label: "Bolsista", description: "Integral ou parcial" },
  { value: "none", label: "Não paga mensalidade", description: "Curso, avulso ou experimental" },
];

export const PACKAGE_INSTALLMENT_OPTIONS = Array.from({ length: MAX_INSTALLMENTS }, (_, i) => ({
  value: String(i + 1),
  label: i === 0 ? "À vista" : `${i + 1}x`,
}));

/** "10 aulas · vale 30 dias" (ou "sem validade"), como em "Vender pacote". */
export function packageFacts(pkg: LessonPackage): string {
  const validity = !pkg.validityDays
    ? "sem validade"
    : pkg.validityDays === 365
      ? "vale 1 ano"
      : `vale ${pkg.validityDays} dias`;
  return `${plural(pkg.lessons, "aula", "aulas")} · ${validity}`;
}

export const SCHOLARSHIP_BY_OPTIONS: SegmentedChoiceOption[] = [
  { value: "percent", label: "% de bolsa", description: "Desconto em % do plano" },
  { value: "amount", label: "Valor a pagar", description: "Quanto o aluno paga" },
];

export const SCHOLARSHIP_KIND_OPTIONS: SegmentedChoiceOption[] = [
  { value: "full", label: "Integral", description: "Não paga mensalidade" },
  { value: "partial", label: "Parcial", description: "Paga uma parte" },
];

export const GUARDIAN_RELATIONSHIPS = ["Mãe", "Pai", "Avó", "Avô", "Tio(a)"];

export const SCHOLARSHIP_REASONS = ["Atleta", "Social", "Família de professor", "Parceria"];

export const DISCOUNT_TYPE_OPTIONS = [
  { value: "fixed", label: "Valor em R$" },
  { value: "percentage", label: "Porcentagem (%)" },
];

// Lido na hora (nao no carregamento do modulo): o fuso do espaco ja esta ligado.
export const todayDateISO = () => dateInSpace();

export function toDefaults(
  client?: Client,
  orgSettings?: OrganizationSettings,
  isClasses = true,
  areaBillingMode: ClassBillingMode = "membership",
  canSellPackage = false,
): ClientFormValues {
  const addr = client?.address;
  const isScholar = Boolean(client?.discount?.scholarship);
  const hasDiscount = Boolean(!isScholar && client?.discount && client.discount.value > 0);
  const paymentMode = defaultPaymentMode({ client, isClasses, areaBillingMode });
  const initialStartDate = client?.planStartDate || todayDateISO();
  const initialStrategy = client?.billingStrategy || orgSettings?.midMonthStrategy || "prorated";
  const initialTiming = client?.cyclePaymentTiming || orgSettings?.billingTiming || "prepaid";
  const defaultDueDay = client?.dueDay ?? orgSettings?.defaultDueDay ?? 10;

  return {
    name: client?.name ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    notes: client?.notes ?? "",
    birthDate: client?.birthDate ?? "",
    cpf: client?.cpf ?? "",
    guardians: (client?.guardians ?? []).map((g) => ({
      name: g.name,
      relationship: g.relationship ?? "",
      phone: g.phone ?? "",
      email: g.email ?? "",
      cpf: g.cpf ?? "",
      financial: g.financial ?? false,
    })),
    address: {
      postalCode: addr?.postalCode ?? "",
      street: addr?.street ?? "",
      number: addr?.number ?? "",
      complement: addr?.complement ?? "",
      neighborhood: addr?.neighborhood ?? "",
      city: addr?.city ?? "",
      state: addr?.state ?? "",
    },
    planId: client?.planId ?? "",
    planStartDate: initialStartDate,
    billPastMonths: "no",
    billingStrategy: initialStrategy,
    cyclePaymentTiming: initialTiming,
    firstChargeAmount: undefined,
    firstChargeDueDate: initialStartDate,
    dueDay: defaultDueDay,
    membershipStatus: client?.membershipStatus ?? "active",
    hasDiscount,
    discountType: client?.discount?.type ?? "fixed",
    discountValue: client?.discount?.value ?? 0,
    discountReason: client?.discount?.reason ?? "",
    paymentMode,
    // Aluno novo com "Pacote de aulas": o cadastro ja vende o pacote.
    sellsPackage: !client && canSellPackage,
    packageId: "",
    packagePriceCents: 0,
    packageInstallments: "1",
    packageFirstDueDate: todayDateISO(),
    scholarshipKind:
      isScholar && !(client?.discount?.type === "percentage" && client.discount.value >= 100)
        ? "partial"
        : "full",
    scholarshipBy: isScholar && client?.discount?.type === "fixed" ? "amount" : "percent",
    scholarshipPercent:
      isScholar && client?.discount?.type === "percentage" && client.discount.value < 100
        ? client.discount.value
        : 50,
    // Valor a pagar: preenchido quando o plano carrega (precisa do preco).
    scholarshipPayCents: undefined,
    discountValidUntil: client?.discount?.validUntil ?? "",
    minorConsentStatus: client?.minorConsentStatus ?? "not_applicable",
    minorConsentAt: client?.minorConsentAt ?? "",
    minorConsentBy: client?.minorConsentBy ?? "",
    hasPaperConsent: client?.minorConsentStatus === "confirmed_paper",
    whatsappConsent: client?.whatsappConsentStatus === "granted",
  };
}

/**
 * Linha de apoio da autorizacao do WhatsApp: quando e quem registrou. Com o
 * telefone preenchido e ainda sem autorizacao, lembra de perguntar na hora, com
 * o aluno na frente (10/12/2026; o switch segue desligado por padrao: e o
 * registro do consentimento, doc product/27 M1).
 */
export function whatsappConsentHint(client: Client | undefined, askNow: { minor: boolean } | null): string {
  const when = client?.whatsappConsentAt ? format(parseISO(client.whatsappConsentAt), "dd/MM/yyyy") : "";
  const by = client?.whatsappConsentBy ? ` · ${client.whatsappConsentBy}` : "";
  if (client?.whatsappConsentStatus === "granted") return `Autorizado em ${when}${by}.`;
  if (client?.whatsappConsentStatus === "revoked") return `Pediu para parar em ${when}${by}.`;
  if (askNow) {
    return askNow.minor
      ? "Pergunte ao responsável se aceita receber avisos e ligue aqui."
      : "Pergunte ao aluno se aceita receber avisos e ligue aqui.";
  }
  return "Lembretes e avisos automáticos só saem com a autorização do aluno ou responsável.";
}
