import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";

export async function getClientIp(): Promise<string> {
  const headerStore = await headers();
  const forwardedFor = headerStore.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  const realIp = headerStore.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }
  return "127.0.0.1";
}

export interface RateLimitOptions {
  key: string;
  maxRequests: number;
  windowSeconds: number;
  /**
   * Recusa quando o banco nao responde (22/12/2026). Para entrada, cadastro,
   * senha, codigos e paginas publicas: sem o contador, um ataque de tentativas
   * passaria livre justo quando o banco esta sob carga. Sem a opcao, deixa
   * passar (contadores internos, que nao podem travar o uso normal).
   */
  failClosed?: boolean;
}

/**
 * Checks whether an action exceeds the rate limit.
 * Uses atomic sliding window stored in Postgres.
 * Returns true if allowed, false if limit exceeded.
 */
export async function checkRateLimit(options: RateLimitOptions): Promise<boolean> {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("check_rate_limit", {
      p_key: options.key,
      p_max_points: options.maxRequests,
      p_window_seconds: options.windowSeconds,
    });

    if (error) {
      logError("[rate-limit] Erro ao verificar rate limit:", error);
      return !options.failClosed;
    }

    if (!data) noteRateLimited(options.key);
    return Boolean(data);
  } catch (err) {
    logError("[rate-limit] Falha inesperada ao checar rate limit:", err);
    return !options.failClosed;
  }
}

/**
 * Resets the rate limit counter for a key (e.g. after successful login).
 */
export async function resetRateLimit(key: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.rpc("reset_rate_limit", { p_key: key });
  } catch (err) {
    logError("[rate-limit] Falha ao resetar rate limit:", err);
  }
}

/** Contadores internos que nao viram evento (o proprio alerta e o limite dos eventos). */
const QUIET_PREFIXES = ["denied", "denied_alert", "sec_events", "crumbs", "browser-error", "browser-error-ip", "browser-error-anon"];

/**
 * Limite estourado vira evento de seguranca (22/12/2026). So o prefixo da
 * chave: o resto pode ter e-mail ou IP.
 */
function noteRateLimited(key: string): void {
  const prefix = key.split(":")[0] ?? key;
  if (QUIET_PREFIXES.includes(prefix)) return;
  void import("./security-events").then(({ recordSecurityEvent }) => recordSecurityEvent({ kind: "rate_limited", event: prefix })).catch(() => undefined);
}
