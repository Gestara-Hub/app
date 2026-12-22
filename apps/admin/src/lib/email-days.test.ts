import { describe, expect, it } from "vitest";
import { brasiliaDay, brasiliaTime, dayHeading, groupByDay, spaceLabel } from "./email-days";

describe("e-mails por dia (Brasília)", () => {
  const now = new Date("2026-12-22T15:00:00Z"); // 12:00 em Brasília

  it("dia e hora em Brasília, não em UTC", () => {
    const lateNight = new Date("2026-12-22T02:30:00Z"); // 23:30 do dia 21 em Brasília
    expect(brasiliaDay(lateNight)).toBe("2026-12-21");
    expect(brasiliaTime(lateNight)).toBe("23:30");
  });

  it("títulos: Hoje, Ontem, dia/mês e ano só quando é outro", () => {
    expect(dayHeading("2026-12-22", now)).toBe("Hoje");
    expect(dayHeading("2026-12-21", now)).toBe("Ontem");
    expect(dayHeading("2026-12-18", now)).toBe("18/12");
    expect(dayHeading("2025-12-18", now)).toBe("18/12/2025");
  });

  it("agrupa na ordem em que vieram", () => {
    const rows = [
      { id: 1, created_at: new Date("2026-12-22T14:00:00Z") },
      { id: 2, created_at: new Date("2026-12-22T03:30:00Z") },
      { id: 3, created_at: new Date("2026-12-22T02:30:00Z") },
    ];
    expect(groupByDay(rows).map((g) => [g.day, g.rows.map((r) => r.id)])).toEqual([
      ["2026-12-22", [1, 2]],
      ["2026-12-21", [3]],
    ]);
  });

  it("espaço sem nome ganha um nome com o código curto", () => {
    expect(spaceLabel("", "ced192d0-c9f4-4bbf")).toBe("Espaço sem nome (ced192d0)");
    expect(spaceLabel("  ", "abc")).toBe("Espaço sem nome (abc)");
    expect(spaceLabel("Academia", "abc")).toBe("Academia");
  });
});
