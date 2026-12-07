/**
 * Webhook de validacao de saque do Asaas (07/12/2026, doc technical/25 §9):
 * regra pura de quando aprovar. Configurado na conta principal, vale para toda
 * saida pedida pela API de todas as subcontas, e responder APPROVED dispensa o
 * codigo por SMS. So aprova o que o GestaraHub registrou antes de pedir
 * (`gateway_outflows`): operacao desconhecida e recusada.
 */

export type OutflowKind = "transfer" | "refund";
export type OutflowStatus = "requested" | "approved" | "refused" | "failed";

export interface OutflowRow {
  id: string;
  organization_id: string;
  kind: OutflowKind;
  amount_cents: number;
  pix_key: string | null;
  gateway_payment_id: string | null;
  gateway_operation_id: string | null;
  status: OutflowStatus;
  created_at: string;
}

/** O que o Asaas pede para validar, ja reduzido ao que a regra usa. */
export type ValidationRequest =
  | { type: "TRANSFER"; operationId: string; amountCents: number; pixKey: string | null }
  | { type: "PIX_REFUND"; operationId: string; amountCents: number; paymentId: string | null }
  | { type: "PAYMENT_SPLIT"; operationId: string; walletId: string | null }
  | { type: "OTHER"; rawType: string; operationId: string | null };

export type ValidationDecision =
  | { status: "APPROVED" }
  | { status: "REFUSED"; refuseReason: string };

/** Pedido sem o id do Asaas ainda vale por este tempo para casar pelo valor. */
export const PENDING_MATCH_WINDOW_MS = 10 * 60_000;

const toCents = (value: unknown): number => Math.round((Number(value) || 0) * 100);
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Le o corpo do Asaas. `null`: corpo sem `type` (recusar). */
export function parseValidationRequest(body: unknown): ValidationRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, Record<string, unknown> | string | undefined>;
  const type = typeof b.type === "string" ? b.type : null;
  if (!type) return null;
  if (type === "TRANSFER" && b.transfer && typeof b.transfer === "object") {
    const t = b.transfer;
    const bank = (t.bankAccount ?? {}) as Record<string, unknown>;
    return { type, operationId: String(t.id ?? ""), amountCents: toCents(t.value), pixKey: str(bank.pixAddressKey) };
  }
  if (type === "PIX_REFUND" && b.pixRefund && typeof b.pixRefund === "object") {
    const r = b.pixRefund;
    return { type, operationId: String(r.id ?? ""), amountCents: toCents(r.value), paymentId: str(r.payment) };
  }
  if (type === "PAYMENT_SPLIT" && b.paymentSplit && typeof b.paymentSplit === "object") {
    const s = b.paymentSplit;
    return { type, operationId: String(s.id ?? ""), walletId: str(s.walletId) };
  }
  const objectKey = Object.keys(b).find((k) => k !== "type");
  const obj = objectKey ? (b[objectKey] as Record<string, unknown> | undefined) : undefined;
  return { type: "OTHER", rawType: type, operationId: obj && obj.id != null ? String(obj.id) : null };
}

/**
 * Chave Pix comparavel: e-mail e aleatoria em minusculas; CPF, CNPJ e celular
 * so com os digitos, sem o 55 do Brasil no celular (o Asaas pode devolver
 * "+5511..." para o "(11) ..." que pedimos).
 */
export function normalizePixKey(key: string | null | undefined): string {
  const clean = (key ?? "").trim().toLowerCase();
  if (!clean) return "";
  if (/^[\d\s().+-]+$/.test(clean)) {
    const digits = clean.replace(/\D/g, "");
    return digits.length === 13 && digits.startsWith("55") ? digits.slice(2) : digits;
  }
  return clean;
}

export function samePixKey(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizePixKey(a);
  return left !== "" && left === normalizePixKey(b);
}

/**
 * Escolhe o registro de um pedido que o Asaas ainda nao identificou (a resposta
 * do Asaas nao foi gravada a tempo): mesmo tipo, valor e destino, ainda
 * "requested", recente. Ambiguo (mais de um) nao casa.
 */
export function pickPendingOutflow(
  request: ValidationRequest,
  candidates: OutflowRow[],
  now: Date,
): OutflowRow | null {
  const fresh = candidates.filter(
    (row) =>
      row.status === "requested" &&
      !row.gateway_operation_id &&
      now.getTime() - Date.parse(row.created_at) <= PENDING_MATCH_WINDOW_MS,
  );
  const matches =
    request.type === "TRANSFER"
      ? fresh.filter((row) => row.kind === "transfer" && row.amount_cents === request.amountCents && samePixKey(row.pix_key, request.pixKey))
      : request.type === "PIX_REFUND"
        ? fresh.filter((row) => row.kind === "refund" && row.amount_cents === request.amountCents && row.gateway_payment_id === request.paymentId)
        : [];
  return matches.length === 1 ? matches[0] : null;
}

/** Decide com o registro achado (ou nenhum). */
export function decideOutflow(
  request: ValidationRequest,
  row: OutflowRow | null,
  masterWalletId: string | null,
): ValidationDecision {
  if (request.type === "PAYMENT_SPLIT") {
    // So a taxa do GestaraHub vira split; recusar devolve o valor a subconta.
    return masterWalletId && request.walletId === masterWalletId
      ? { status: "APPROVED" }
      : { status: "REFUSED", refuseReason: "Split não reconhecido pelo GestaraHub." };
  }
  if (request.type === "OTHER") {
    return { status: "REFUSED", refuseReason: "Operação não pedida pelo GestaraHub." };
  }
  if (!row) return { status: "REFUSED", refuseReason: "Operação não pedida pelo GestaraHub." };
  if (row.status === "refused" || row.status === "failed") {
    return { status: "REFUSED", refuseReason: "Pedido já recusado no GestaraHub." };
  }
  if (row.amount_cents !== request.amountCents) {
    return { status: "REFUSED", refuseReason: "Valor diferente do pedido no GestaraHub." };
  }
  if (request.type === "TRANSFER") {
    if (row.kind !== "transfer") return { status: "REFUSED", refuseReason: "Operação não pedida pelo GestaraHub." };
    // Sem a chave no corpo, vale o id da operacao (gravado da resposta do proprio pedido).
    if (request.pixKey && !samePixKey(row.pix_key, request.pixKey)) {
      return { status: "REFUSED", refuseReason: "Destino diferente do pedido no GestaraHub." };
    }
  } else {
    if (row.kind !== "refund") return { status: "REFUSED", refuseReason: "Operação não pedida pelo GestaraHub." };
    if (request.paymentId && row.gateway_payment_id !== request.paymentId) {
      return { status: "REFUSED", refuseReason: "Pagamento diferente do pedido no GestaraHub." };
    }
  }
  // "requested" ou "approved" (o Asaas tentou de novo): aprova.
  return { status: "APPROVED" };
}
