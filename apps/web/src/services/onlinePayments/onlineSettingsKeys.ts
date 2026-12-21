/**
 * Quem grava o que em `settings.onlinePayments` (revisão de segurança de
 * 21/12/2026). As telas mudam só as escolhas do espaço; a conta do parceiro
 * (ids, situação, chave, encerramento, avisos, bloqueios) é gravada só pelo
 * servidor, pelas actions próprias e pelos avisos do parceiro. Antes, a porta
 * geral e a configuração inicial regravavam o objeto que vinha do navegador, e
 * o dono pedia o encerramento da conta sem o código de confirmação.
 *
 * Módulo sem "use server": usado pela porta geral (world/tables) e pelas actions.
 */

type Row = Record<string, unknown>;

const isBool = (v: unknown): v is boolean => typeof v === "boolean";

/** Escolhas que as telas gravam, cada uma com o tipo aceito. */
const EDITABLE: Record<string, (value: unknown) => boolean> = {
  enabled: isBool,
  pixKey: (v) => typeof v === "string" && v.length <= 140,
  defaultExpiresInMinutes: (v) => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 60 * 24 * 365,
  passFeeToCustomer: isBool,
  passFeePix: isBool,
  passFeeCard: isBool,
  passFeeBoleto: isBool,
  passFeeChoice: isBool,
  acceptedMethods: (v) =>
    typeof v === "object" && v !== null && !Array.isArray(v) &&
    Object.entries(v as Row).every(([k, x]) => ["pix", "card", "boleto"].includes(k) && isBool(x)),
};

/** Chaves que o navegador pode mudar. */
export const ONLINE_EDITABLE_KEYS: readonly string[] = Object.keys(EDITABLE);

/**
 * Junta o que está no banco (`current`) com o que a tela mandou (`sent`): das
 * chaves editáveis vale o que veio (se o tipo bate; `undefined` apaga), e o
 * resto fica sempre como está no banco. Sem nada no banco e nada editável, `undefined`.
 */
export function mergeOnlineSettings(current: unknown, sent: unknown): Row | undefined {
  const base = current && typeof current === "object" ? (current as Row) : {};
  const incoming = sent && typeof sent === "object" ? (sent as Row) : {};
  const out: Row = {};
  for (const [key, value] of Object.entries(base)) {
    // Tarifas vivem na coluna gateway_fees, nunca em settings.
    if (!(key in EDITABLE) && key !== "gatewayFees") out[key] = value;
  }
  for (const key of ONLINE_EDITABLE_KEYS) {
    const source = key in incoming ? incoming : base;
    const value = source[key];
    if (value === undefined || value === null) continue;
    if (EDITABLE[key](value)) out[key] = value;
    else if (base[key] !== undefined) out[key] = base[key];
  }
  // Conta encerrada ou em encerramento: a cobrança online não liga de novo.
  if (out.closure && out.enabled === true) out.enabled = false;
  return Object.keys(out).length > 0 ? out : undefined;
}
