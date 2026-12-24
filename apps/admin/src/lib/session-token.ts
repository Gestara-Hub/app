import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Tempo da sessao do painel (doc technical/26, secao 8): cai depois de 12 horas
 * sem uso e, mesmo em uso, 7 dias depois da entrada. O inicio e o ultimo uso vao
 * em cookies assinados (HMAC) presos ao usuario, para o navegador nao poder
 * estender. O proxy renova o ultimo uso a cada pagina aberta.
 */
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_IDLE_SECONDS = 12 * 60 * 60;
export const SESSION_STARTED_COOKIE = "gestara-admin-started";
export const SESSION_SEEN_COOKIE = "gestara-admin-seen";
/** Nome proprio dos cookies de login do painel (no local, o app dos clientes usa o mesmo host). */
export const AUTH_COOKIE_NAME = "gestara-admin";

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function sameSignature(signature: string, expected: string): boolean {
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function signSessionStart(secret: string, authUserId: string, startedAtMs: number): string {
  const payload = `${startedAtMs}.${authUserId}`;
  return `${payload}.${sign(secret, payload)}`;
}

/** Ultimo uso: assinado com outro prefixo, para nao servir no lugar do inicio. */
export function signSessionSeen(secret: string, authUserId: string, seenAtMs: number): string {
  return `${seenAtMs}.${authUserId}.${sign(secret, `seen.${seenAtMs}.${authUserId}`)}`;
}

type Parsed = { ok: true; atMs: number } | { ok: false };

function parse(value: string, authUserId: string, nowMs: number, payloadOf: (at: string, user: string) => string, secret: string): Parsed {
  const [at, userId, signature] = value.split(".");
  if (!at || !userId || !signature || userId !== authUserId) return { ok: false };
  if (!sameSignature(signature, sign(secret, payloadOf(at, userId)))) return { ok: false };
  const atMs = Number(at);
  if (!Number.isFinite(atMs) || atMs > nowMs + 60_000) return { ok: false };
  return { ok: true, atMs };
}

/** Usuario dono do cookie de inicio, sem conferir nada (o proxy so usa para assinar o ultimo uso). */
export function sessionStartUserId(value: string | undefined): string | null {
  return value?.split(".")[1] || null;
}

export type SessionStartCheck =
  | { ok: true; startedAtMs: number; lastSeenAtMs: number }
  | { ok: false; reason: "missing" | "invalid" | "expired" | "idle" };

/**
 * Confere o inicio (teto de 7 dias) e o ultimo uso (12 horas). Sem cookie de
 * ultimo uso (sessao de antes desta regra), vale a hora da entrada.
 */
export function verifySessionStart(
  secret: string,
  authUserId: string,
  value: string | undefined,
  nowMs: number,
  seenValue?: string,
): SessionStartCheck {
  if (!value) return { ok: false, reason: "missing" };
  const started = parse(value, authUserId, nowMs, (at, user) => `${at}.${user}`, secret);
  if (!started.ok) return { ok: false, reason: "invalid" };
  if (nowMs - started.atMs >= SESSION_MAX_AGE_SECONDS * 1000) return { ok: false, reason: "expired" };
  let lastSeenAtMs = started.atMs;
  if (seenValue) {
    const seen = parse(seenValue, authUserId, nowMs, (at, user) => `seen.${at}.${user}`, secret);
    if (!seen.ok) return { ok: false, reason: "invalid" };
    lastSeenAtMs = Math.max(lastSeenAtMs, seen.atMs);
  }
  if (nowMs - lastSeenAtMs >= SESSION_IDLE_SECONDS * 1000) return { ok: false, reason: "idle" };
  return { ok: true, startedAtMs: started.atMs, lastSeenAtMs };
}

export const sessionCookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge,
});
