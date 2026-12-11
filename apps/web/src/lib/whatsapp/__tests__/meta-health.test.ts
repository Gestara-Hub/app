import { describe, expect, it } from "vitest";
import { META_SECURITY_CENTER_URL, platformLinkFor } from "@gestarahub/contracts";
import { dailyLimitOf, parseMetaHealth } from "../meta-health";

// Situacao do numero na Meta (doc technical/07 §1.6). Resposta real de
// 17/11/2026: conta sem pagamento (141006), nome em analise e erros de
// chamadas por SIP (ignorados).
const AT = "2026-11-17T23:00:00.000Z";

const BLOCKED_BY_PAYMENT = {
  name_status: "PENDING_REVIEW",
  quality_rating: "GREEN",
  health_status: {
    can_send_message: "BLOCKED",
    entities: [
      {
        entity_type: "PHONE_NUMBER",
        can_send_message: "LIMITED",
        errors: [{ error_code: 138024, error_description: "WhatsApp Business calling cannot use SIP" }],
      },
      {
        entity_type: "WABA",
        can_send_message: "BLOCKED",
        errors: [{ error_code: 141006, error_description: "There is an error with the payment method." }],
      },
      { entity_type: "APP", can_send_message: "AVAILABLE", errors: [{ error_code: 138025 }] },
    ],
  },
};

describe("situação na Meta", () => {
  it("conta sem pagamento: bloqueado, com o motivo em português e sem os erros de chamada", () => {
    expect(parseMetaHealth(BLOCKED_BY_PAYMENT, AT)).toEqual({
      checkedAt: AT,
      sendState: "blocked",
      paymentBlocked: true,
      nameStatus: "pending_review",
      quality: "green",
      issues: [
        {
          code: 141006,
          payment: true,
          text: "A conta do WhatsApp do espaço está sem forma de pagamento válida na Meta. Cadastre um cartão.",
          metaDescription: "There is an error with the payment method.",
        },
      ],
    });
  });

  it("tudo certo: liberado, sem problemas, com o limite diário", () => {
    expect(
      parseMetaHealth(
        { name_status: "APPROVED", quality_rating: "GREEN", messaging_limit_tier: "TIER_1K", health_status: { can_send_message: "AVAILABLE", entities: [] } },
        AT,
      ),
    ).toEqual({ checkedAt: AT, sendState: "available", paymentBlocked: false, nameStatus: "approved", quality: "green", dailyLimit: 1000, issues: [] });
  });

  it("erro desconhecido entra com o código; pagamento também pelo texto da Meta", () => {
    const health = parseMetaHealth(
      {
        health_status: {
          can_send_message: "BLOCKED",
          entities: [{ errors: [{ error_code: 141999, error_description: "Something else" }, { error_code: 141500, error_description: "Payment account disabled" }] }],
        },
      },
      AT,
    );
    expect(health.issues.map((i) => [i.code, i.payment])).toEqual([
      [141999, false],
      [141500, true],
    ]);
    expect(health.issues[0].text).toBe("A Meta apontou um problema na conta do WhatsApp (código 141999).");
    expect(health.paymentBlocked).toBe(true);
  });

  it("limite diário pela faixa da Meta", () => {
    expect(dailyLimitOf("TIER_250")).toBe(250);
    expect(dailyLimitOf("TIER_10K")).toBe(10000);
    expect(dailyLimitOf("TIER_UNLIMITED")).toBeNull();
    expect(dailyLimitOf(undefined)).toBeUndefined();
    expect(dailyLimitOf("OUTRO")).toBeUndefined();
  });

  it("141010 (empresa sem verificação) ganha texto próprio e não conta como pagamento", () => {
    const health = parseMetaHealth(
      {
        health_status: {
          can_send_message: "LIMITED",
          entities: [{ entity_type: "BUSINESS", can_send_message: "LIMITED", errors: [{ error_code: 141010 }] }],
        },
      },
      "2026-12-10T12:00:00.000Z",
    );
    expect(health.sendState).toBe("limited");
    expect(health.paymentBlocked).toBe(false);
    expect(health.issues[0]?.text).toMatch(/não foi verificada/);
  });

  it("guarda o texto e a solução que a Meta manda com o erro", () => {
    const health = parseMetaHealth(
      {
        health_status: {
          can_send_message: "LIMITED",
          entities: [
            {
              entity_type: "BUSINESS",
              errors: [{ error_code: 141010, error_description: "  Business is\n not verified. ", possible_solution: "Verify the business." }],
            },
          ],
        },
      },
      "2026-12-10T12:00:00.000Z",
    );
    expect(health.issues[0]?.metaDescription).toBe("Business is not verified.");
    expect(health.issues[0]?.metaSolution).toBe("Verify the business.");
  });

  it("link da verificação vai ao portfólio certo; sem id válido, à Central de segurança", () => {
    const link = (id?: string, stored?: string) =>
      platformLinkFor("whatsapp.meta_verification_url", stored, { business_id: id });
    expect(link("123456")).toBe(`${META_SECURITY_CENTER_URL}?business_id=123456`);
    expect(link(undefined)).toBe(META_SECURITY_CENTER_URL);
    expect(link("abc&x=1")).toBe(META_SECURITY_CENTER_URL);
    // Link trocado no painel admin vale; link fora da Meta, nao.
    expect(link("1", "https://business.facebook.com/nova?b={business_id}")).toBe("https://business.facebook.com/nova?b=1");
    expect(link("1", "https://exemplo.com/?b={business_id}")).toBe(`${META_SECURITY_CENTER_URL}?business_id=1`);
  });
});
