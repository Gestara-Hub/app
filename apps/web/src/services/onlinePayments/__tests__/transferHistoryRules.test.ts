import { describe, expect, it } from "vitest";
import {
  planHistoryPage,
  transferCountsAsWithdrawn,
  transferMatchesStatus,
  type TransferMovement,
} from "../transferHistoryRules";

/** Saques no Historico de movimentacoes (07/12/2026). */

const transfer = (id: string, eventAt: string, status = "DONE"): TransferMovement => ({
  id,
  eventAt,
  hasTime: true,
  valueCents: 1_000,
  feeCents: 0,
  status,
  needsConfirmation: false,
});

const at = (hour: number) => `2026-12-07T${String(hour).padStart(2, "0")}:00:00.000Z`;

describe("saque no filtro de situação", () => {
  it("concluído em Pagas, pedido em Aguardando, cancelado em Canceladas", () => {
    expect(transferMatchesStatus("DONE", "paid")).toBe(true);
    expect(transferMatchesStatus("PENDING", "awaiting")).toBe(true);
    expect(transferMatchesStatus("BANK_PROCESSING", "open")).toBe(true);
    expect(transferMatchesStatus("CANCELLED", "open")).toBe(false);
    expect(transferMatchesStatus("FAILED", "canceled")).toBe(true);
    expect(transferMatchesStatus("DONE", "refunded")).toBe(false);
    expect(transferMatchesStatus("FAILED", "all")).toBe(true);
  });

  it("cancelado e com falha não contam como sacado", () => {
    expect(transferCountsAsWithdrawn("DONE")).toBe(true);
    expect(transferCountsAsWithdrawn("PENDING")).toBe(true);
    expect(transferCountsAsWithdrawn("CANCELLED")).toBe(false);
    expect(transferCountsAsWithdrawn("FAILED")).toBe(false);
  });
});

describe("intercalar saques e recebimentos", () => {
  // Recebimentos as 20h, 18h, 16h, 14h e 12h; saques as 19h e 13h.
  const receipts = [at(20), at(18), at(16), at(14), at(12)];
  const transfers = [transfer("t13", at(13)), transfer("t19", at(19))];

  it("primeira página: mais novo primeiro, saque no meio", () => {
    const plan = planHistoryPage(receipts, transfers, 0, 3);
    expect(plan.total).toBe(7);
    expect(plan.slots).toEqual([
      { kind: "receipt", index: 0 },
      { kind: "transfer", transfer: transfers[1] },
      { kind: "receipt", index: 1 },
    ]);
    expect(plan.receiptRange).toEqual({ from: 0, to: 1 });
  });

  it("página do meio busca só a faixa certa dos recebimentos", () => {
    const plan = planHistoryPage(receipts, transfers, 3, 3);
    expect(plan.slots).toEqual([
      { kind: "receipt", index: 2 },
      { kind: "receipt", index: 3 },
      { kind: "transfer", transfer: transfers[0] },
    ]);
    expect(plan.receiptRange).toEqual({ from: 2, to: 3 });
  });

  it("última página com o que sobra", () => {
    const plan = planHistoryPage(receipts, transfers, 6, 3);
    expect(plan.slots).toEqual([{ kind: "receipt", index: 4 }]);
  });

  it("só saques: nenhuma busca de recebimentos", () => {
    const plan = planHistoryPage([], transfers, 0, 10);
    expect(plan.receiptRange).toBeNull();
    expect(plan.slots.map((s) => (s.kind === "transfer" ? s.transfer.id : s.index))).toEqual(["t19", "t13"]);
  });

  it("no empate de horário, o recebimento vem antes", () => {
    const plan = planHistoryPage([at(10)], [transfer("t10", at(10))], 0, 2);
    expect(plan.slots[0]).toEqual({ kind: "receipt", index: 0 });
  });
});
