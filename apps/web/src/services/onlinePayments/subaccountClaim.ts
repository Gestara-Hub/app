/**
 * Trava contra uma segunda subconta para o mesmo espaco (07/12/2026).
 *
 * Cada subconta custa R$ 12,90 a conta principal e, depois de 48 h, nao sai
 * mais pela API. Antes de chamar o Asaas, a ativacao marca `gateway_status`
 * como `opening:<ISO>` so se o espaco nao tem subconta nem outra abertura em
 * curso (update condicional, atomico no banco). Doc product/19, secao 4.
 */

export const OPENING_PREFIX = "opening:";

/** Mais que o tempo maximo da ativacao (150 s na pagina): depois disso a marca e de uma tentativa que morreu. */
export const OPENING_STALE_MS = 5 * 60_000;

export type SubaccountClaimState =
  /** Sem subconta e sem abertura em curso: pode abrir. */
  | { kind: "free" }
  /** O espaco ja tem subconta gravada. */
  | { kind: "has-account" }
  /** Outra tentativa esta abrindo agora. */
  | { kind: "opening" }
  /** Marca antiga: a tentativa morreu sem gravar; conferir no Asaas antes de abrir. */
  | { kind: "stale" };

export function openingMark(now: Date): string {
  return `${OPENING_PREFIX}${now.toISOString()}`;
}

export function isOpeningStatus(status: string | null | undefined): boolean {
  return (status ?? "").startsWith(OPENING_PREFIX);
}

export function subaccountClaimState(
  row: { gateway_account_id: string | null; gateway_status: string | null },
  now: Date,
): SubaccountClaimState {
  if (row.gateway_account_id) return { kind: "has-account" };
  if (!isOpeningStatus(row.gateway_status)) return { kind: "free" };
  const startedAt = Date.parse((row.gateway_status ?? "").slice(OPENING_PREFIX.length));
  if (Number.isNaN(startedAt) || now.getTime() - startedAt > OPENING_STALE_MS) return { kind: "stale" };
  return { kind: "opening" };
}
