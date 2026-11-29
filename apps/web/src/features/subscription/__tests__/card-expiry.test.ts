import { describe, expect, it } from "vitest";
import { cardExpiryIssue } from "../subscription-checkout-schema";

// Validade do cartao no checkout do plano (27/11/2026). Hoje: 27/11/2026.
const TODAY = "2026-11-27";

describe("validade do cartão", () => {
  it("aceita do mês atual em diante", () => {
    expect(cardExpiryIssue("11/26", TODAY)).toBeNull();
    expect(cardExpiryIssue("01/30", TODAY)).toBeNull();
  });

  it("mês que não existe", () => {
    expect(cardExpiryIssue("13/28", TODAY)).toBe("Mês inválido: use de 01 a 12.");
    expect(cardExpiryIssue("00/28", TODAY)).toBe("Mês inválido: use de 01 a 12.");
  });

  it("vencido, formato errado e ano longe demais", () => {
    expect(cardExpiryIssue("10/26", TODAY)).toBe("Cartão vencido.");
    expect(cardExpiryIssue("12/25", TODAY)).toBe("Cartão vencido.");
    expect(cardExpiryIssue("1/28", TODAY)).toBe("Use o formato MM/AA.");
    expect(cardExpiryIssue("", TODAY)).toBe("Use o formato MM/AA.");
    expect(cardExpiryIssue("12/99", TODAY)).toBe("Confira o ano da validade.");
  });
});
