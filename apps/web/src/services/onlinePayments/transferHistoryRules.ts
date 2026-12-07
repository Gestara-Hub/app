/**
 * Saques no Historico de movimentacoes (07/12/2026, doc product/15): regra pura
 * de qual saque entra em cada filtro e de como intercalar saques e recebimentos
 * pela data, com a paginacao do banco.
 */

/** Situacao do saque no Asaas. */
export type TransferStatus = "PENDING" | "BANK_PROCESSING" | "DONE" | "CANCELLED" | "FAILED";

export interface TransferMovement {
  id: string;
  /** Quando foi pedido (do registro do GestaraHub) ou o dia do Asaas ao meio-dia. */
  eventAt: string;
  /** `false`: o Asaas so informa o dia (saque de antes do registro): sem hora na lista. */
  hasTime: boolean;
  valueCents: number;
  /** Tarifa do saque cobrada pelo parceiro (hoje, zero no Pix). */
  feeCents: number;
  status: string;
  /** Esperando o codigo do Asaas (sem o webhook de validacao). */
  needsConfirmation: boolean;
  receiptUrl?: string;
  /** Quem pediu no GestaraHub; vazio no saque feito fora do app ou de antes do registro. */
  requestedByName?: string;
}

/** Mesmos valores do filtro de situacao do historico. */
export type HistoryStatusFilter = "open" | "paid" | "awaiting" | "canceled" | "refunded" | "all";

/**
 * Saque no filtro de situacao: concluido = "Pagas"; pedido ou em processamento
 * = "Aguardando"; cancelado ou com falha = "Canceladas". Estorno nao se aplica.
 */
export function transferMatchesStatus(status: string, filter: HistoryStatusFilter): boolean {
  const done = status === "DONE";
  const waiting = status === "PENDING" || status === "BANK_PROCESSING";
  const stopped = status === "CANCELLED" || status === "FAILED";
  switch (filter) {
    case "open":
      return done || waiting;
    case "paid":
      return done;
    case "awaiting":
      return waiting;
    case "canceled":
      return stopped;
    case "refunded":
      return false;
    case "all":
      return true;
  }
}

/** Saque que conta como dinheiro que saiu (nao cancelado nem com falha). */
export function transferCountsAsWithdrawn(status: string): boolean {
  return status !== "CANCELLED" && status !== "FAILED";
}

export type HistorySlot = { kind: "receipt"; index: number } | { kind: "transfer"; transfer: TransferMovement };

export interface HistoryPagePlan {
  /** Faixa dos recebimentos a buscar no banco (inclusiva); `null` se a pagina so tem saques. */
  receiptRange: { from: number; to: number } | null;
  /** A pagina na ordem: recebimento pela posicao na lista do banco, ou o saque. */
  slots: HistorySlot[];
  total: number;
}

/**
 * Intercala pela data (mais novo primeiro; no empate, o recebimento antes) e
 * devolve so a pagina pedida. `receiptTimes` sao os instantes de todos os
 * recebimentos do filtro, na mesma ordem da consulta da pagina (mais novo primeiro).
 */
export function planHistoryPage(
  receiptTimes: string[],
  transfers: TransferMovement[],
  offset: number,
  pageSize: number,
): HistoryPagePlan {
  const sorted = [...transfers].sort((a, b) => Date.parse(b.eventAt) - Date.parse(a.eventAt));
  const end = offset + pageSize;
  const slots: HistorySlot[] = [];
  let i = 0;
  let j = 0;
  for (let position = 0; position < end && (i < receiptTimes.length || j < sorted.length); position += 1) {
    const takeReceipt =
      i < receiptTimes.length && (j >= sorted.length || Date.parse(receiptTimes[i]) >= Date.parse(sorted[j].eventAt));
    const slot: HistorySlot = takeReceipt ? { kind: "receipt", index: i++ } : { kind: "transfer", transfer: sorted[j++] };
    if (position >= offset) slots.push(slot);
  }
  const indexes = slots.flatMap((s) => (s.kind === "receipt" ? [s.index] : []));
  return {
    receiptRange: indexes.length ? { from: indexes[0], to: indexes[indexes.length - 1] } : null,
    slots,
    total: receiptTimes.length + sorted.length,
  };
}
