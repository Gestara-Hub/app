"use server";

import { logError } from "@/lib/log";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Não quero receber estas dicas" (doc product/33): para os e-mails automaticos
 * do espaco a que o link pertence. Rota publica: nao le nem mostra nada dele.
 */
export async function stopTipsAction(token: string): Promise<{ ok: boolean; message?: string }> {
  const invalid = { ok: false, message: "Este link não vale mais. Responda o e-mail que paramos por aqui." };
  if (typeof token !== "string" || !UUID.test(token)) return invalid;
  const allowed = await checkRateLimit({ failClosed: true, key: `stop-tips:${await getClientIp()}`, maxRequests: 20, windowSeconds: 600 });
  if (!allowed) return { ok: false, message: "Muitas tentativas. Aguarde alguns minutos." };
  const { data, error } = await createSupabaseAdminClient().rpc("stop_activation_emails", { p_token: token });
  if (error) {
    logError("[activation] Pedido para não receber dicas falhou:", error);
    return { ok: false, message: "Não foi possível salvar agora. Tente de novo." };
  }
  return data === true ? { ok: true } : invalid;
}
