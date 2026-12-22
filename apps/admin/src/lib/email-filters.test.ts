import { describe, expect, it } from "vitest";
import { parseEmailFilters } from "./email-filters";

describe("filtros da tela E-mails", () => {
  const now = new Date("2026-12-15T15:00:00Z");

  it("aceita tipo, resultado e período conhecidos", () => {
    expect(parseEmailFilters({ q: " ana ", kind: "signup_link", status: "failed", period: "7" }, 2, now)).toEqual({
      filters: { q: "ana", kind: "signup_link", status: "failed", page: 2 },
      range: { from: "2026-12-09", to: "2026-12-15" },
    });
  });

  it("valor fora da lista vira sem filtro", () => {
    expect(parseEmailFilters({ q: " ", kind: "x'; drop", status: "lido", period: "999" }, 1, now)).toEqual({
      filters: { q: undefined, kind: undefined, status: undefined, page: 1 },
      range: {},
    });
  });

  it("espaço: só um código simples", () => {
    expect(parseEmailFilters({ space: "ced192d0-c9f4-4bbf-bd73-3a7a1f52f35c" }, 1, now).filters.space).toBe("ced192d0-c9f4-4bbf-bd73-3a7a1f52f35c");
    expect(parseEmailFilters({ space: "x' or 1=1" }, 1, now).filters.space).toBeUndefined();
  });
});
