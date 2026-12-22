import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Conferencia de segredos e assinaturas de webhook, so do servidor (auditoria
 * de 30/10/2026). Comparacao em tempo constante: `!==` deixa medir quantos
 * caracteres batem pelo tempo da resposta.
 */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Assinatura da Meta (`X-Hub-Signature-256: sha256=<hex>`): HMAC-SHA256 do
 * corpo cru com o segredo do app. Sem ela, qualquer um mudava a situacao das
 * mensagens de qualquer espaco pelo id da mensagem.
 */
export function validMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  return safeEqual(header, expected);
}

/**
 * Token do webhook de cada subconta do Asaas (22/12/2026). Antes todas as
 * subcontas usavam o mesmo ASAAS_WEBHOOK_SECRET: quem visse o token de uma
 * (no painel do Asaas da subconta) forjava avisos de qualquer espaco. Agora
 * cada subconta recebe o seu, derivado do segredo e do espaco, e a URL leva
 * `?space=<espaco>` para a rota saber qual token conferir. A conta principal
 * segue com o ASAAS_WEBHOOK_SECRET puro.
 */
export function asaasSubaccountWebhookToken(secret: string, organizationId: string): string {
  return createHmac("sha256", secret).update(`asaas-webhook:${organizationId}`, "utf8").digest("hex");
}

/** URL do webhook de uma subconta: a base com `?space=<espaco>`. */
export function asaasSubaccountWebhookUrl(baseUrl: string, organizationId: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("space", organizationId);
  return url.toString();
}
