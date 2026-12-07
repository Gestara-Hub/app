import { describe, expect, it } from "vitest";
import { isFeatureRolledOut, resolvePlatformSwitch } from "@gestarahub/contracts";

/** Configuracoes da plataforma (07/12/2026): valor de cada interruptor e da liberacao por espaco. */
describe("resolvePlatformSwitch", () => {
  it("usa o valor gravado; sem a linha, o padrao", () => {
    expect(resolvePlatformSwitch("online_payments.charges_enabled", { "online_payments.charges_enabled": false })).toBe(false);
    expect(resolvePlatformSwitch("online_payments.charges_enabled", {})).toBe(true);
  });

  it("sem conseguir ler: pausa o que custa ou move dinheiro, segue o resto", () => {
    expect(resolvePlatformSwitch("online_payments.new_accounts_enabled", null)).toBe(false);
    expect(resolvePlatformSwitch("online_payments.withdrawals_enabled", null)).toBe(false);
    expect(resolvePlatformSwitch("whatsapp.official_sending_enabled", null)).toBe(true);
    expect(resolvePlatformSwitch("signup.new_spaces_enabled", null)).toBe(true);
  });
});

describe("isFeatureRolledOut", () => {
  it("ninguem, so piloto e todos", () => {
    expect(isFeatureRolledOut({ mode: "off", organizationIds: ["a"] }, "a")).toBe(false);
    expect(isFeatureRolledOut({ mode: "pilot", organizationIds: ["a"] }, "a")).toBe(true);
    expect(isFeatureRolledOut({ mode: "pilot", organizationIds: ["a"] }, "b")).toBe(false);
    expect(isFeatureRolledOut({ mode: "pilot", organizationIds: ["a"] }, null)).toBe(false);
    expect(isFeatureRolledOut({ mode: "all", organizationIds: [] }, "b")).toBe(true);
    expect(isFeatureRolledOut(undefined, "a")).toBe(false);
  });
});
