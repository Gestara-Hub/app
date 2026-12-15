"use server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError, withErrorScope } from "@/lib/log";
import { requireSameOrganization, requireSpaceOwner, requireTenant } from "../server/tenant";
import { realSubaccountKey } from "./gatewaySetup";
import { type MoneyOutKind, sendMoneyOutEmailCode, startMoneyOutCode } from "./moneyOutCode";

/**
 * Pedir o codigo antes de saque e estorno (07/12/2026, doc technical/25 §9).
 * `required: false`: demonstracao ou sem parceiro de verdade, a tela segue sem codigo.
 */
export type MoneyOutCodeResult =
  | { ok: true; required: false }
  | { ok: true; required: true; method: "app"; maskedEmail: string }
  | { ok: true; required: true; method: "email"; maskedEmail: string; resendInSeconds: number }
  | { ok: false; message: string; resendInSeconds?: number };

export type MoneyOutCodeTarget =
  | { kind: "transfer"; organizationId: string; amountCents: number }
  | { kind: "refund"; chargeId: string }
  | { kind: "account_close"; organizationId: string }
  | { kind: "space_delete"; organizationId: string }
  | { kind: "space_export" };

/** O que vai sair, se sair de verdade pelo Asaas. `null`: sem codigo. */
async function realMoneyOut(target: MoneyOutCodeTarget): Promise<{ kind: MoneyOutKind; amountCents: number } | null> {
  const admin = createSupabaseAdminClient();
  // Excluir o espaco: sempre pede o codigo (nao depende do Asaas).
  if (target.kind === "space_delete") {
    await requireSameOrganization(target.organizationId, { profiles: ["owner"] });
    return { kind: "space_delete", amountCents: 0 };
  }
  // Baixar os dados: tambem com a exclusao agendada, que `requireTenant` recusa.
  if (target.kind === "space_export") {
    await requireSpaceOwner();
    return { kind: "space_export", amountCents: 0 };
  }
  if (target.kind === "account_close") {
    await requireSameOrganization(target.organizationId, { profiles: ["owner"] });
    const { data: org } = await admin.from("organizations").select("gateway_api_key").eq("id", target.organizationId).maybeSingle();
    return realSubaccountKey(org?.gateway_api_key) ? { kind: "account_close", amountCents: 0 } : null;
  }
  if (target.kind === "transfer") {
    await requireSameOrganization(target.organizationId, { profiles: ["owner"] });
    const { data: org } = await admin.from("organizations").select("gateway_api_key").eq("id", target.organizationId).maybeSingle();
    return org?.gateway_api_key && process.env.ASAAS_API_KEY ? { kind: "transfer", amountCents: target.amountCents } : null;
  }
  const ctx = await requireTenant();
  ctx.require("billing:manage");
  const { data: payments } = await admin
    .from("online_payments")
    .select("amount_cents, gateway_provider, gateway_payment_id")
    .eq("charge_id", target.chargeId)
    .eq("organization_id", ctx.organizationId)
    .eq("status", "paid")
    .is("refund_handled_at", null)
    .order("paid_at", { ascending: false })
    .limit(1);
  const payment = payments?.[0];
  if (!payment || payment.gateway_provider !== "asaas" || !payment.gateway_payment_id) return null;
  const { data: org } = await admin.from("organizations").select("gateway_api_key").eq("id", ctx.organizationId).maybeSingle();
  return realSubaccountKey(org?.gateway_api_key) ? { kind: "refund", amountCents: Number(payment.amount_cents) || 0 } : null;
}

/** Abre o passo do codigo: app autenticador se a pessoa tem, senao manda por e-mail. */
export async function startMoneyOutCodeAction(target: MoneyOutCodeTarget): Promise<MoneyOutCodeResult> {
  return withErrorScope(async () => {
    try {
      const real = await realMoneyOut(target);
      if (!real) return { ok: true, required: false };
      const started = await startMoneyOutCode(real.kind, real.amountCents);
      return started.ok ? { ...started, required: true } : started;
    } catch (err) {
      logError("[moneyOutCode] Erro ao pedir o código:", err);
      return { ok: false, message: "Não foi possível pedir o código. Tente novamente." };
    }
  });
}

/** "Reenviar código" e "Receber por e-mail" (quem tem o app e esta sem ele a mao). */
export async function sendMoneyOutEmailCodeAction(target: MoneyOutCodeTarget): Promise<MoneyOutCodeResult> {
  return withErrorScope(async () => {
    try {
      const real = await realMoneyOut(target);
      if (!real) return { ok: true, required: false };
      const sent = await sendMoneyOutEmailCode(real.kind, real.amountCents);
      return sent.ok ? { ...sent, required: true } : sent;
    } catch (err) {
      logError("[moneyOutCode] Erro ao enviar o código:", err);
      return { ok: false, message: "Não foi possível enviar o código. Tente novamente." };
    }
  });
}
