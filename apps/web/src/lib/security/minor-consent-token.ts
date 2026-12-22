import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Codigo do link da autorizacao do responsavel (22/12/2026). Antes o link era
 * /consent/minor/<id do aluno>: quem soubesse o id (aparece em outras telas e
 * em registros) abria a pagina e autorizava sem prazo. Agora o link leva o id,
 * um prazo e uma assinatura do servidor; sem a assinatura certa ou depois do
 * prazo, a pagina nao abre. So no servidor (usa o segredo).
 */
export const MINOR_CONSENT_LINK_DAYS = 30;

function secret(): string {
  const key = process.env.PUBLIC_LINK_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new Error("PUBLIC_LINK_SECRET ou SUPABASE_SERVICE_ROLE_KEY ausente.");
  return key;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(`minor-consent:${payload}`).digest("base64url").slice(0, 32);
}

/** Codigo para o link: `<aluno>.<prazo em base 36>.<assinatura>`. */
export function signMinorConsentToken(studentId: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + MINOR_CONSENT_LINK_DAYS * 86_400;
  const payload = `${studentId}.${expires.toString(36)}`;
  return `${payload}.${sign(payload)}`;
}

export type MinorConsentTokenCheck = { ok: true; studentId: string } | { ok: false; reason: "invalid" | "expired" };

export function verifyMinorConsentToken(token: unknown, now = Date.now()): MinorConsentTokenCheck {
  if (typeof token !== "string" || token.length > 200) return { ok: false, reason: "invalid" };
  let value: string;
  try {
    value = decodeURIComponent(token);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  const lastDot = value.lastIndexOf(".");
  const middleDot = value.lastIndexOf(".", lastDot - 1);
  if (lastDot <= 0 || middleDot <= 0) return { ok: false, reason: "invalid" };
  const payload = value.slice(0, lastDot);
  const given = Buffer.from(value.slice(lastDot + 1));
  const expected = Buffer.from(sign(payload));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "invalid" };
  const expires = parseInt(value.slice(middleDot + 1, lastDot), 36);
  if (!Number.isFinite(expires) || expires * 1000 < now) return { ok: false, reason: "expired" };
  return { ok: true, studentId: value.slice(0, middleDot) };
}
