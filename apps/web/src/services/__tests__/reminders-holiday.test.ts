import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReminders } from "@/lib/messages/reminders";
import { setCurrentActor } from "@/mocks/currentActor";
import { store } from "@/mocks/store";
import { turmasService } from "@/services/classes";
import { communicationService } from "@/services/communication";
import { createClass, createInstructor, resetAcademy } from "@/test/academy";

/**
 * "Feriado na segunda: fechar ou manter?" (doc product/32, 19/12/2026): feriado
 * dos proximos 7 dias com aula marcada vira tarefa para quem gerencia turmas.
 * Hoje: quinta, 08/10/2026; Nossa Senhora Aparecida cai na segunda, 12/10.
 */
const TODAY = "2026-10-08";
const MON = { weekday: 1 as const, start: "18:00", end: "19:00" };

beforeEach(async () => {
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  resetAcademy();
  setCurrentActor({ userId: "usr-ac-ana", name: "Ana Ribeiro", profile: "owner" });
  const eva = await createInstructor("Eva");
  await createClass({ name: "Judô", instructorId: eva.id, slots: [MON] });
});

afterEach(() => {
  vi.setSystemTime(new Date("2026-09-22T12:00:00"));
});

const holidayGroup = async () => {
  const sources = await communicationService.getReminderSources();
  return buildReminders(sources, { today: TODAY }).find((g) => g.key === "holiday");
};

describe("lembrete de feriado", () => {
  it("feriado na segunda com aula marcada vira tarefa", async () => {
    const group = await holidayGroup();
    expect(group?.items.map((i) => [i.key, i.studentName, i.detail, i.href])).toEqual([
      ["holiday:2026-10-12", "Nossa Senhora Aparecida", "Segunda-feira, 12/10 · 1 aula marcada", "/settings?tab=horarios"],
    ]);
  });

  it("espaço fechado no feriado não lembra mais", async () => {
    await turmasService.createScheduleException({ scope: "space", startDate: "2026-10-12", endDate: "2026-10-12", reason: "Feriado" });
    expect(await holidayGroup()).toBeUndefined();
  });

  it("professor não recebe (quem decide é quem gerencia turmas)", async () => {
    store.users.push({
      id: "usr-eva", organizationId: store.organization.id, name: "Eva", email: "eva@teste.local", profile: "professional",
      professionalId: store.professionals[0].id, status: "active", createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
    });
    setCurrentActor({ userId: "usr-eva", name: "Eva", profile: "professional" });
    expect(await holidayGroup()).toBeUndefined();
  });
});
