import { describe, expect, it } from "vitest";
import { isModalPlanNotice, isTopPlanNotice, planNoticeCopy } from "../plan-notice-copy";

describe("avisos da mensalidade do plano", () => {
  const renewsOn = "2026-12-19";

  it("diz o valor e o vencimento", () => {
    const { text } = planNoticeCopy({ kind: "renews_soon", renewsOn }, "Profissional", 7990);
    expect(text.replace(/ /g, " ")).toBe("Pague R$ 79,90 do Plano Profissional até 19/12 para seguir sem pausa.");
  });

  it("no topo, tudo menos a assinatura encerrada", () => {
    expect(isTopPlanNotice({ kind: "renews_soon", renewsOn })).toBe(true);
    expect(isTopPlanNotice({ kind: "closed", renewsOn })).toBe(false);
  });

  it("a modal só abre depois do vencimento", () => {
    expect(isModalPlanNotice({ kind: "renews_soon", renewsOn }, "2026-12-16")).toBe(false);
    expect(isModalPlanNotice({ kind: "payment_pending", renewsOn }, renewsOn)).toBe(false);
    expect(isModalPlanNotice({ kind: "payment_pending", renewsOn }, "2026-12-20")).toBe(true);
  });
});
