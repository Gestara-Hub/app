import { describe, expect, it } from "vitest";
import {
  decideOutflow,
  normalizePixKey,
  parseValidationRequest,
  pickPendingOutflow,
  type OutflowRow,
} from "../withdrawalValidationRules";

const now = new Date("2026-12-07T15:00:00.000Z");
const row = (over: Partial<OutflowRow> = {}): OutflowRow => ({
  id: "o1",
  organization_id: "org1",
  kind: "transfer",
  amount_cents: 15000,
  pix_key: "dono@exemplo.com",
  gateway_payment_id: null,
  gateway_operation_id: "tr_1",
  status: "requested",
  created_at: "2026-12-07T14:59:50.000Z",
  ...over,
});

describe("parseValidationRequest", () => {
  it("le saque, estorno Pix, split e outros", () => {
    expect(
      parseValidationRequest({ type: "TRANSFER", transfer: { id: "tr_1", value: 150, bankAccount: { pixAddressKey: "dono@exemplo.com" } } }),
    ).toEqual({ type: "TRANSFER", operationId: "tr_1", amountCents: 15000, pixKey: "dono@exemplo.com" });
    expect(parseValidationRequest({ type: "PIX_REFUND", pixRefund: { id: "rf_1", value: 99.9, payment: "pay_1" } })).toEqual({
      type: "PIX_REFUND",
      operationId: "rf_1",
      amountCents: 9990,
      paymentId: "pay_1",
    });
    expect(parseValidationRequest({ type: "PAYMENT_SPLIT", paymentSplit: { id: "sp_1", walletId: "w_master" } })).toEqual({
      type: "PAYMENT_SPLIT",
      operationId: "sp_1",
      walletId: "w_master",
    });
    expect(parseValidationRequest({ type: "BILL", bill: { id: 623471 } })).toEqual({ type: "OTHER", rawType: "BILL", operationId: "623471" });
    expect(parseValidationRequest({})).toBeNull();
  });
});

describe("normalizePixKey", () => {
  it("compara celular com e sem o 55 e e-mail sem caixa", () => {
    expect(normalizePixKey("+55 (11) 91234-5678")).toBe(normalizePixKey("(11) 91234-5678"));
    expect(normalizePixKey(" Dono@Exemplo.com ")).toBe("dono@exemplo.com");
    expect(normalizePixKey("123.456.789-09")).toBe("12345678909");
  });
});

describe("decideOutflow", () => {
  const transfer = { type: "TRANSFER" as const, operationId: "tr_1", amountCents: 15000, pixKey: "dono@exemplo.com" };

  it("aprova o saque registrado com mesmo valor e destino", () => {
    expect(decideOutflow(transfer, row(), null)).toEqual({ status: "APPROVED" });
    // O Asaas tentou de novo depois de aprovado.
    expect(decideOutflow(transfer, row({ status: "approved" }), null)).toEqual({ status: "APPROVED" });
  });

  it("recusa saque desconhecido, valor ou destino diferente e pedido ja recusado", () => {
    expect(decideOutflow(transfer, null, null).status).toBe("REFUSED");
    expect(decideOutflow({ ...transfer, amountCents: 15001 }, row(), null).status).toBe("REFUSED");
    expect(decideOutflow({ ...transfer, pixKey: "outro@exemplo.com" }, row(), null).status).toBe("REFUSED");
    expect(decideOutflow(transfer, row({ status: "failed" }), null).status).toBe("REFUSED");
    expect(decideOutflow(transfer, row({ kind: "refund" }), null).status).toBe("REFUSED");
  });

  it("sem a chave no corpo, vale o registro achado pelo id", () => {
    expect(decideOutflow({ ...transfer, pixKey: null }, row(), null)).toEqual({ status: "APPROVED" });
  });

  it("estorno Pix confere o pagamento", () => {
    const refund = { type: "PIX_REFUND" as const, operationId: "rf_1", amountCents: 15000, paymentId: "pay_1" };
    const refundRow = row({ kind: "refund", pix_key: null, gateway_payment_id: "pay_1" });
    expect(decideOutflow(refund, refundRow, null)).toEqual({ status: "APPROVED" });
    expect(decideOutflow({ ...refund, paymentId: "pay_2" }, refundRow, null).status).toBe("REFUSED");
  });

  it("split so para a carteira do GestaraHub; outros tipos recusados", () => {
    const split = { type: "PAYMENT_SPLIT" as const, operationId: "sp_1", walletId: "w_master" };
    expect(decideOutflow(split, null, "w_master")).toEqual({ status: "APPROVED" });
    expect(decideOutflow(split, null, "w_other").status).toBe("REFUSED");
    expect(decideOutflow(split, null, null).status).toBe("REFUSED");
    expect(decideOutflow({ type: "OTHER", rawType: "BILL", operationId: "1" }, null, null).status).toBe("REFUSED");
  });
});

describe("pickPendingOutflow", () => {
  const transfer = { type: "TRANSFER" as const, operationId: "tr_9", amountCents: 15000, pixKey: "dono@exemplo.com" };
  const pending = row({ gateway_operation_id: null });

  it("casa o pedido recente sem id pelo valor e destino", () => {
    expect(pickPendingOutflow(transfer, [pending], now)).toBe(pending);
  });

  it("nao casa ambiguo, antigo, sem a chave ou ja decidido", () => {
    expect(pickPendingOutflow(transfer, [pending, row({ id: "o2", gateway_operation_id: null })], now)).toBeNull();
    expect(pickPendingOutflow(transfer, [row({ gateway_operation_id: null, created_at: "2026-12-07T14:40:00.000Z" })], now)).toBeNull();
    expect(pickPendingOutflow({ ...transfer, pixKey: null }, [pending], now)).toBeNull();
    expect(pickPendingOutflow(transfer, [row({ gateway_operation_id: null, status: "approved" })], now)).toBeNull();
  });
});
