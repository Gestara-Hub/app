import { describe, expect, it } from "vitest";
import { OPENING_STALE_MS, openingMark, subaccountClaimState } from "../subaccountClaim";

/** Uma subconta por espaco (07/12/2026): cada uma custa R$ 12,90 a conta principal. */
describe("subaccountClaimState", () => {
  const now = new Date("2026-12-07T12:00:00.000Z");

  it("libera espaco sem subconta e sem abertura", () => {
    expect(subaccountClaimState({ gateway_account_id: null, gateway_status: "not_configured" }, now)).toEqual({ kind: "free" });
    expect(subaccountClaimState({ gateway_account_id: null, gateway_status: null }, now)).toEqual({ kind: "free" });
  });

  it("recusa espaco que ja tem subconta, qualquer que seja o status", () => {
    expect(subaccountClaimState({ gateway_account_id: "acc_1", gateway_status: "approved" }, now)).toEqual({ kind: "has-account" });
    expect(subaccountClaimState({ gateway_account_id: "acc_1", gateway_status: "not_configured" }, now)).toEqual({ kind: "has-account" });
  });

  it("recusa enquanto outra abertura esta em curso", () => {
    const started = new Date(now.getTime() - 60_000);
    expect(subaccountClaimState({ gateway_account_id: null, gateway_status: openingMark(started) }, now)).toEqual({ kind: "opening" });
  });

  it("marca antiga ou ilegivel vira tentativa morta", () => {
    const old = new Date(now.getTime() - OPENING_STALE_MS - 1);
    expect(subaccountClaimState({ gateway_account_id: null, gateway_status: openingMark(old) }, now)).toEqual({ kind: "stale" });
    expect(subaccountClaimState({ gateway_account_id: null, gateway_status: "opening:lixo" }, now)).toEqual({ kind: "stale" });
  });
});
