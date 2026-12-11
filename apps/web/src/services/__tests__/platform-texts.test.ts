import { describe, expect, it } from "vitest";
import {
  instagramHandleOf,
  isValidPlatformText,
  resolvePlatformFlag,
  resolvePlatformText,
} from "@gestarahub/contracts";
import { metaCostPoints } from "@/lib/whatsapp/meta-cost";

describe("textos da plataforma no painel admin", () => {
  it("usa o valor do painel quando valido e o padrao quando nao", () => {
    expect(resolvePlatformText("contact.support_email", "suporte@gestarahub.com.br")).toBe("suporte@gestarahub.com.br");
    expect(resolvePlatformText("contact.support_email", "sem arroba")).toBe("contato@gestarahub.com.br");
    expect(resolvePlatformText("contact.support_email", undefined)).toBe("contato@gestarahub.com.br");
    expect(resolvePlatformText("whatsapp.meta_free_replies", "2000")).toBe("2000");
    expect(resolvePlatformText("whatsapp.meta_free_replies", "1.000")).toBe("1000");
  });

  it("Instagram so aceita link https do instagram.com", () => {
    expect(isValidPlatformText("contact.instagram_url", "https://www.instagram.com/outro/")).toBe(true);
    expect(isValidPlatformText("contact.instagram_url", "http://www.instagram.com/outro/")).toBe(false);
    expect(isValidPlatformText("contact.instagram_url", "https://instagram.com.golpe.io/x")).toBe(false);
    expect(instagramHandleOf("https://www.instagram.com/gestarahub/")).toBe("gestarahub");
  });

  it("Scale a venda: o do painel, ou fora da venda sem ele", () => {
    expect(resolvePlatformFlag("subscription.scale_on_sale", { "subscription.scale_on_sale": true })).toBe(true);
    expect(resolvePlatformFlag("subscription.scale_on_sale", {})).toBe(false);
    expect(resolvePlatformFlag("subscription.scale_on_sale", null)).toBe(false);
  });

  it("cota de respostas gratis da Meta entra no texto", () => {
    expect(metaCostPoints(2000)).toContain(
      "Responder quem escreveu para você nas últimas 24 horas é grátis, até 2.000 respostas por mês.",
    );
    expect(metaCostPoints().some((p) => p.includes("até 1.000 respostas"))).toBe(true);
    expect(metaCostPoints(0)).toContain("Responder quem escreveu para você nas últimas 24 horas é grátis.");
    expect(metaCostPoints(2000)).toHaveLength(6);
  });
});
