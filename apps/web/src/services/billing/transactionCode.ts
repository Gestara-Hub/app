import type { Id } from "@gestarahub/contracts";
import { store } from "@/services/world/store";
import { realAccountInBrowser } from "../world/delegate";
import { findChargeByTransactionCodeAction } from "./transactionCodeActions";

/** Outra cobranca paga com o mesmo codigo do comprovante (aviso de pagamento repetido). */
export interface TransactionCodeMatch {
  chargeId: Id;
  studentName: string;
  amountCents: number;
  paidAt?: string;
}

/**
 * Codigo do comprovante ja usado em outro pagamento do espaco? (07/12/2026)
 * Pega o mesmo comprovante lancado duas vezes. Conta real: no banco; demonstracao:
 * no espaco local.
 */
export async function findChargeByTransactionCode(code: string, exceptChargeId?: Id): Promise<TransactionCodeMatch | null> {
  const term = code.trim().toLowerCase();
  if (!term) return null;
  if (realAccountInBrowser()) return findChargeByTransactionCodeAction(code, exceptChargeId);
  const match = store.charges.find(
    (c) => c.id !== exceptChargeId && c.status === "paid" && c.transactionCode?.trim().toLowerCase() === term,
  );
  if (!match) return null;
  const student = store.clients.find((s) => s.id === match.studentId);
  return {
    chargeId: match.id,
    studentName: student?.name ?? "outro aluno",
    amountCents: match.amountCents,
    paidAt: match.paidAt,
  };
}
