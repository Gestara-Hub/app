import { formatDate } from "@gestarahub/core/format";
import type { FinancialEntryType, PaymentMethod } from "@gestarahub/contracts";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { PAYMENT_METHODS } from "@/lib/labels";
import { apiError } from "@/services/world/ops";
import { dateInSpace, isIsoDate } from "@gestarahub/core/date";

export { clone } from "@/services/world/ops";

export function todayISO(): string {
  return dateInSpace();
}

export function currentCompetence(): string {
  return dateInSpace().slice(0, 7);
}

/** "2026-09-10" -> "10/09/2026" (sem passar por Date, evita UTC). */
export function dateLabel(date: string): string {
  return formatDate(date);
}

/** "2026-10" -> "outubro". */
export function monthName(competence: string): string {
  return format(parseISO(`${competence}-01`), "MMMM", { locale: ptBR });
}

export const isValidDate = isIsoDate;

export function isEntryType(value: unknown): value is FinancialEntryType {
  return value === "income" || value === "expense";
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return PAYMENT_METHODS.includes(value as PaymentMethod);
}

export function conflict(message: string) {
  return apiError("VALIDATION", message, { httpStatus: 409 });
}
