import { describe, expect, it } from "vitest";
import { mergeOnlineSettings } from "../onlineSettingsKeys";

/** Conta do parceiro em settings.onlinePayments: a tela só muda as escolhas (21/12/2026). */
describe("configurações de recebimento vindas da tela", () => {
  const db = { enabled: true, pixKey: "chave", gatewayStatus: "approved", asaasStatus: { general: "APPROVED" }, balanceBlocks: [{ id: "b1" }] };

  it("a tela não forja encerramento, situação da conta nem bloqueios", () => {
    const merged = mergeOnlineSettings(db, {
      enabled: true,
      closure: { status: "requested" },
      gatewayStatus: "rejected",
      asaasStatus: {},
      balanceBlocks: [],
      gatewayFees: { pix: 0 },
    });
    expect(merged).toEqual(db);
  });

  it("muda as escolhas da tela e recusa tipo errado", () => {
    const merged = mergeOnlineSettings(db, { enabled: false, pixKey: 123, acceptedMethods: { pix: true, card: false, boleto: false } });
    expect(merged).toMatchObject({ enabled: false, pixKey: "chave", acceptedMethods: { pix: true, card: false, boleto: false } });
  });

  it("com encerramento no banco, não liga de novo", () => {
    expect(mergeOnlineSettings({ closure: { status: "requested" } }, { enabled: true })).toEqual({ closure: { status: "requested" }, enabled: false });
  });

  it("sem nada no banco nem escolha válida, fica sem o bloco", () => {
    expect(mergeOnlineSettings(undefined, { gatewayStatus: "approved" })).toBeUndefined();
  });
});
