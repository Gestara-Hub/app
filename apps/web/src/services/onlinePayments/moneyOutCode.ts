import type { User } from "@supabase/supabase-js";
import { formatCents } from "@gestarahub/core/format";
import { sendTwoFactorCodeEmail } from "@/lib/email/ses";
import { logError } from "@/lib/log";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { maskEmail } from "@/lib/security/two-factor-rules";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { discardEmailCode, issueEmailCode, verifyEmailCode } from "../server/twoFactor";

/**
 * Codigo para confirmar dinheiro saindo (07/12/2026, doc technical/25 §9,
 * camada 1): todo saque e estorno de verdade pede um codigo antes de chamar o
 * Asaas, porque o webhook de validacao dispensa o codigo por SMS do Asaas. Quem
 * tem o aplicativo autenticador usa o app; os outros recebem o codigo no e-mail
 * da conta, sem configurar nada. O "lembrar este aparelho" do login nao vale aqui.
 */

/**
 * Zona de perigo (14/12/2026): "account_close" encerra a conta de recebimento e
 * "space_delete" agenda a exclusao do espaco; os dois usam o mesmo codigo.
 * "space_export" baixa os dados (15/12/2026), com proposito proprio: o codigo do
 * download nao serve para dinheiro nem para excluir, e o contrario tambem nao.
 */
export type MoneyOutKind = "transfer" | "refund" | "account_close" | "space_delete" | "space_export";
export type MoneyOutCodeMethod = "app" | "email";

export interface MoneyOutConfirmation {
  method: MoneyOutCodeMethod;
  code: string;
}

const CODE_RE = /^\d{6}$/;

function emailPurpose(kind: MoneyOutKind): "money_out" | "space_export" {
  return kind === "space_export" ? "space_export" : "money_out";
}

/** Usuario da sessao do Supabase (o mesmo id do `users` do app). */
async function sessionUser(): Promise<{ supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>; user: User } | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { supabase, user } : null;
}

async function verifiedTotpFactorId(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>): Promise<string | null> {
  const { data } = await supabase.auth.mfa.listFactors();
  return (data?.all ?? []).find((f) => f.factor_type === "totp" && f.status === "verified")?.id ?? null;
}

/** O que vai ser confirmado, para o e-mail: "o saque de R$ 150,00". */
export function moneyOutLabel(kind: MoneyOutKind, amountCents: number): string {
  if (kind === "account_close") return "o encerramento da conta de recebimento";
  if (kind === "space_delete") return "a exclusão do espaço";
  if (kind === "space_export") return "o download dos dados do espaço";
  const value = formatCents(Math.max(0, Math.round(amountCents)));
  return kind === "transfer" ? `o saque de ${value}` : `o estorno de ${value}`;
}

export type MoneyOutCodeStart =
  | { ok: true; method: "app"; maskedEmail: string }
  | { ok: true; method: "email"; maskedEmail: string; resendInSeconds: number }
  | { ok: false; message: string; resendInSeconds?: number };

/** Manda o codigo para o e-mail da conta. */
export async function sendMoneyOutEmailCode(kind: MoneyOutKind, amountCents: number): Promise<MoneyOutCodeStart> {
  const session = await sessionUser();
  const email = session?.user.email ?? "";
  if (!session || !email) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const meta = session.user.user_metadata ?? {};
  const name = String(meta.full_name ?? meta.name ?? "");
  const admin = createSupabaseAdminClient();
  const issued = await issueEmailCode(admin, session.user.id, emailPurpose(kind));
  if (!issued.ok) {
    if (issued.reason === "wait") {
      return {
        ok: false,
        message: `Enviamos um código há pouco. Aguarde ${issued.resendInSeconds} s para pedir outro.`,
        resendInSeconds: issued.resendInSeconds,
      };
    }
    if (issued.reason === "limit") return { ok: false, message: "Muitos envios. Aguarde 15 minutos e tente de novo." };
    return { ok: false, message: "Não foi possível enviar o código. Tente novamente." };
  }
  const sent = await sendTwoFactorCodeEmail({ toEmail: email, toName: name || email, code: issued.code, confirms: moneyOutLabel(kind, amountCents) });
  if (!sent.ok) {
    await discardEmailCode(admin, session.user.id, emailPurpose(kind));
    return { ok: false, message: sent.error };
  }
  return { ok: true, method: "email", maskedEmail: maskEmail(email), resendInSeconds: issued.resendInSeconds };
}

/** Comeca a confirmacao: app autenticador se a pessoa tem, senao codigo no e-mail. */
export async function startMoneyOutCode(kind: MoneyOutKind, amountCents: number): Promise<MoneyOutCodeStart> {
  const session = await sessionUser();
  if (!session) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  if (await verifiedTotpFactorId(session.supabase)) {
    return { ok: true, method: "app", maskedEmail: maskEmail(session.user.email ?? "") };
  }
  return sendMoneyOutEmailCode(kind, amountCents);
}

/**
 * Confere o codigo antes de chamar o Asaas. `null`: certo; texto: o erro para a
 * tela. So o download passa o tipo: os outros dividem o mesmo proposito.
 */
export async function checkMoneyOutCode(
  confirmation: MoneyOutConfirmation | undefined,
  kind: MoneyOutKind = "transfer",
): Promise<string | null> {
  if (!confirmation) return "Confirme com o código para continuar.";
  const code = String(confirmation.code ?? "").replace(/\s/g, "");
  if (!CODE_RE.test(code)) return confirmation.method === "app" ? "Digite os 6 números do aplicativo." : "Digite os 6 números do e-mail.";
  const session = await sessionUser();
  if (!session) return "Sua sessão expirou. Entre de novo.";
  // Mesmo limite do login: 6 tentativas a cada 5 minutos por pessoa.
  if (!(await checkRateLimit({ failClosed: true, key: `two_factor:${session.user.id}`, maxRequests: 6, windowSeconds: 300 }))) {
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  }
  try {
    if (confirmation.method === "app") {
      const factorId = await verifiedTotpFactorId(session.supabase);
      if (!factorId) return "O aplicativo autenticador não está ligado. Receba o código por e-mail.";
      const { error } = await session.supabase.auth.mfa.challengeAndVerify({ factorId, code });
      return error ? "Código inválido. Confira o aplicativo e tente de novo." : null;
    }
    const check = await verifyEmailCode(createSupabaseAdminClient(), session.user.id, emailPurpose(kind), code);
    if (check === "ok") return null;
    if (check === "locked") return "Muitas tentativas com este código. Peça um código novo.";
    if (check === "expired") return "Este código venceu. Peça um código novo.";
    return "Código inválido. Confira o e-mail e tente de novo.";
  } catch (err) {
    logError("[moneyOutCode] Falha ao conferir o código:", err);
    return "Não foi possível conferir o código agora. Tente de novo.";
  }
}
