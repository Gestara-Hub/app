"use server";

import { logError } from "@/lib/log";
import { likeExact } from "@/lib/supabase/like";
import { requireTenant } from "../server/tenant";
import type { TransactionCodeMatch } from "./transactionCode";

/**
 * Conta real: outra cobranca paga do espaco com o mesmo codigo do comprovante
 * (maiuscula e minuscula iguais). So um aviso: qualquer falha devolve `null`.
 */
export async function findChargeByTransactionCodeAction(
  code: string,
  exceptChargeId?: string,
): Promise<TransactionCodeMatch | null> {
  const term = code.trim();
  if (!term) return null;
  try {
    const ctx = await requireTenant();
    let query = ctx.client
      .from("charges")
      .select("id, student_id, amount_cents, paid_at")
      .eq("organization_id", ctx.organizationId)
      .eq("status", "paid")
      .ilike("transaction_code", likeExact(term))
      .order("paid_at", { ascending: false })
      .limit(1);
    if (exceptChargeId) query = query.neq("id", exceptChargeId);
    const { data, error } = await query;
    if (error) throw error;
    const row = data?.[0];
    if (!row) return null;
    const { data: student } = await ctx.client
      .from("clients")
      .select("name")
      .eq("organization_id", ctx.organizationId)
      .eq("id", row.student_id)
      .maybeSingle();
    return {
      chargeId: String(row.id),
      studentName: student?.name ? String(student.name) : "outro aluno",
      amountCents: Number(row.amount_cents) || 0,
      paidAt: row.paid_at ? String(row.paid_at) : undefined,
    };
  } catch (err) {
    logError("[transactionCode] Erro ao conferir o código do comprovante:", err);
    return null;
  }
}
