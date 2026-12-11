import { describe, expect, it } from "vitest";
import { assistedSendResolves, metaCodeOfReason, metaReasonForCode } from "../meta-error-text";

// 10/12/2026: depois da recusa da Meta, a tela oferece o envio pelo WhatsApp do
// aparelho so quando ele resolve.
describe("recusa da Meta e envio assistido", () => {
  it("acha o código no texto guardado", () => {
    expect(metaCodeOfReason(metaReasonForCode(132001))).toBe(132001);
    expect(metaCodeOfReason("O WhatsApp recusou o envio (código 999999): x")).toBe(999999);
    expect(metaCodeOfReason("(#131047) Re-engagement message")).toBe(131047);
    expect(metaCodeOfReason(undefined)).toBeUndefined();
  });

  it("modelo, janela e pagamento oferecem o assistido; número inválido e opt-out não", () => {
    expect(assistedSendResolves(metaReasonForCode(132001))).toBe(true);
    expect(assistedSendResolves(metaReasonForCode(131047))).toBe(true);
    expect(assistedSendResolves(metaReasonForCode(141006))).toBe(true);
    expect(assistedSendResolves(metaReasonForCode(131026))).toBe(false);
    expect(assistedSendResolves(metaReasonForCode(131050))).toBe(false);
    expect(assistedSendResolves("Falha qualquer")).toBe(false);
  });
});
