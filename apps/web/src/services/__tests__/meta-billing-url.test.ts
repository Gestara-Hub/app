import { describe, expect, it } from "vitest";
import {
  DEFAULT_META_BILLING_URL_TEMPLATE,
  META_TEMPLATES_URL,
  platformLinkFor,
  META_BILLING_HUB_URL,
  isValidMetaBillingUrlTemplate,
  metaBillingUrlFor,
} from "@gestarahub/contracts";

/** Link do pagamento na Meta (10/12/2026): modelo do painel admin + id da conta do espaco. */
describe("link do pagamento na Meta", () => {
  it("troca {waba_id} pelo id da conta do espaço", () => {
    expect(metaBillingUrlFor(DEFAULT_META_BILLING_URL_TEMPLATE, "123456")).toBe(
      "https://business.facebook.com/billing_hub/payment_settings/?asset_id=123456",
    );
  });

  it("sem id da conta, ou id estranho, abre a central de cobrança", () => {
    expect(metaBillingUrlFor(DEFAULT_META_BILLING_URL_TEMPLATE, undefined)).toBe(META_BILLING_HUB_URL);
    expect(metaBillingUrlFor(DEFAULT_META_BILLING_URL_TEMPLATE, "12&x=1")).toBe(META_BILLING_HUB_URL);
  });

  it("modelo fora da Meta ou sem https não vale: usa o padrão", () => {
    expect(isValidMetaBillingUrlTemplate("https://evil.example/?a={waba_id}")).toBe(false);
    expect(isValidMetaBillingUrlTemplate("http://business.facebook.com/x")).toBe(false);
    expect(isValidMetaBillingUrlTemplate("https://facebook.com.evil.io/x")).toBe(false);
    expect(metaBillingUrlFor("https://evil.example/?a={waba_id}", "1")).toBe(
      "https://business.facebook.com/billing_hub/payment_settings/?asset_id=1",
    );
  });

  it("modelo sem {waba_id} vale igual para todos", () => {
    expect(metaBillingUrlFor("https://business.facebook.com/wa/manage/home/", "1")).toBe("https://business.facebook.com/wa/manage/home/");
  });
});

describe("link dos modelos na Meta", () => {
  it("abre os modelos da conta do espaço; sem o id, a lista geral", () => {
    expect(platformLinkFor("whatsapp.meta_templates_url", null, { waba_id: "2195237384753193" })).toBe(
      `${META_TEMPLATES_URL}?waba_id=2195237384753193`,
    );
    expect(platformLinkFor("whatsapp.meta_templates_url", null, {})).toBe(META_TEMPLATES_URL);
  });
});
