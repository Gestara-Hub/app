import { logWarn } from "@/lib/log";

/**
 * Captcha invisivel do cadastro (Cloudflare Turnstile, 22/12/2026). Quem e
 * gente nao ve nada; robo que cria contas em serie nao passa. Segue o fluxo da
 * Cloudflare para widget existente: o navegador manda o token, so o servidor
 * fala com o siteverify, e o aceite exige `success`, a acao da tela e um dos
 * dominios de `TURNSTILE_HOSTNAMES`. Qualquer falha (Cloudflare fora do ar,
 * resposta estranha, dominio faltando) recusa. Desligado sem `TURNSTILE_SECRET`
 * (local e testes).
 */
export const CAPTCHA_MESSAGE = "Não conseguimos confirmar que você não é um robô. Recarregue a página e tente de novo.";

/** Acao do widget do cadastro (1 a 32 letras, numeros, "_" ou "-"). */
export const SIGNUP_CAPTCHA_ACTION = "signup";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function secret(): string | undefined {
  return process.env.TURNSTILE_SECRET?.trim() || undefined;
}

export function captchaEnabled(): boolean {
  return Boolean(secret());
}

/** Dominios aceitos na resposta do siteverify (em producao, sem localhost). */
export function captchaHostnames(): Set<string> {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** `true` se o token vale para a acao e o dominio (ou o captcha esta desligado). */
export async function verifyCaptcha(token: unknown, ip: string | undefined, expectedAction: string): Promise<boolean> {
  const key = secret();
  if (!key) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const hostnames = captchaHostnames();
  if (hostnames.size === 0) {
    logWarn("[captcha] TURNSTILE_HOSTNAMES vazio: cadastro recusado até configurar");
    return false;
  }
  const body = new URLSearchParams({ secret: key, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      logWarn("[captcha] Cloudflare respondeu com erro; cadastro recusado", { status: response.status });
      return false;
    }
    const result = (await response.json()) as { success?: boolean; action?: string; hostname?: string; "error-codes"?: string[] };
    if (result["error-codes"]?.includes("invalid-input-secret")) logWarn("[captcha] TURNSTILE_SECRET recusado pela Cloudflare");
    return (
      result.success === true &&
      result.action === expectedAction &&
      typeof result.hostname === "string" &&
      hostnames.has(result.hostname.toLowerCase())
    );
  } catch (error) {
    logWarn("[captcha] Cloudflare fora do ar; cadastro recusado", error);
    return false;
  }
}
