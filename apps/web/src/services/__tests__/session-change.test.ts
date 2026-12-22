import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { turmasService } from "@/services/classes";
import { createClass, createInstructor, createStudent, resetAcademy, sessionIdOf } from "@/test/academy";

/**
 * "Aula alterada" (doc product/32, etapa 2, 19/12/2026): outro horario e/ou
 * outra pessoa so naquela data. A aula segue com o id do horario da grade.
 * Hoje congelado em 22/09/2026 (terca).
 */

const TUE = { weekday: 2 as const, start: "15:00", end: "16:00" };
const lastAudit = () => (store.auditLog.at(-1)?.summary ?? "").replace(/ /g, " ");
const changes = () => (store.scheduleExceptions ?? []).filter((e) => e.kind === "changed");

async function setup() {
  const sensei = await createInstructor("Sensei");
  const mestre = await createInstructor("Mestre");
  const judo = await createClass({ name: "Judô", instructorId: sensei.id, slots: [TUE] });
  const sessionId = sessionIdOf(judo.id, "2026-09-29", "15:00");
  return { sensei, mestre, judo, sessionId };
}

async function sessionOn(classGroupId: string, date: string) {
  const [s] = await turmasService.listSessions({ classGroupId, dateFrom: date, dateTo: date });
  return s;
}

describe("alterar a aula", () => {
  beforeEach(() => resetAcademy());

  it("horário e pessoa mudam só nesta data; a aula segue a mesma (reserva fica)", async () => {
    const { mestre, judo, sessionId } = await setup();
    const student = await createStudent("Ana");
    await turmasService.reserveSession({ classGroupId: judo.id, sessionId, studentId: student.id });

    const detail = await turmasService.changeSession(sessionId, {
      start: "18:00",
      end: "19:00",
      instructorId: mestre.id,
      reason: "Tatame em reforma",
    });
    expect(detail).toMatchObject({ id: sessionId, start: "18:00", end: "19:00", instructorName: "Mestre", isSubstitute: true });
    expect(detail.change).toMatchObject({ originalStart: "15:00", originalEnd: "16:00", reason: "Tatame em reforma" });
    expect(lastAudit()).toContain("alterou a aula de 29/09/2026 às 15:00 da turma Judô: 15:00 para 18:00, com Mestre");

    const changed = await sessionOn(judo.id, "2026-09-29");
    expect(changed).toMatchObject({ id: sessionId, start: "18:00", occupiedCount: 1 });
    expect(store.reservations.find((r) => r.sessionId === sessionId)?.status).toBe("reserved");
    // A semana seguinte segue a grade.
    expect(await sessionOn(judo.id, "2026-10-06")).toMatchObject({ start: "15:00", instructorName: "Sensei" });
    expect((await sessionOn(judo.id, "2026-10-06")).change).toBeUndefined();
  });

  it("não deixa encavalar com outra aula da turma nem com outra aula de quem dá a aula", async () => {
    const { sensei, mestre, sessionId } = await setup();
    // Turma com duas aulas na terca: a das 15h nao pode ir para cima da das 17h.
    const twice = await createClass({
      name: "Jiu-Jitsu",
      instructorId: mestre.id,
      slots: [
        { weekday: 2, start: "10:00", end: "11:00" },
        { weekday: 2, start: "12:00", end: "13:00" },
      ],
    });
    await expect(
      turmasService.changeSession(sessionIdOf(twice.id, "2026-09-29", "10:00"), {
        start: "12:30",
        end: "13:30",
        instructorId: mestre.id,
      }),
    ).rejects.toMatchObject({ code: "CLASS_SCHEDULE_CONFLICT" });

    // O Sensei passa a aula para 10h, onde o Mestre ja da aula: trocar para o Mestre bate.
    await expect(
      turmasService.changeSession(sessionId, { start: "10:30", end: "11:30", instructorId: mestre.id }),
    ).rejects.toMatchObject({ code: "CLASS_SCHEDULE_CONFLICT" });
    await expect(
      turmasService.changeSession(sessionId, { start: "16:00", end: "15:00", instructorId: sensei.id }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(changes()).toHaveLength(0);
  });

  it("cancelar e reativar não apagam a alteração; desfazer volta à grade", async () => {
    const { sensei, judo, sessionId } = await setup();
    await turmasService.changeSession(sessionId, { start: "18:00", end: "19:00", instructorId: sensei.id });
    expect(changes()).toHaveLength(1);

    await turmasService.createScheduleException({
      scope: "session",
      classGroupId: judo.id,
      sessionStart: "15:00",
      startDate: "2026-09-29",
      endDate: "2026-09-29",
    });
    expect(await sessionOn(judo.id, "2026-09-29")).toMatchObject({ status: "canceled", start: "18:00" });
    await expect(
      turmasService.changeSession(sessionId, { start: "19:00", end: "20:00", instructorId: sensei.id }),
    ).rejects.toThrow("Esta aula está cancelada");

    await turmasService.restoreSession(sessionId);
    expect(await sessionOn(judo.id, "2026-09-29")).toMatchObject({ status: "scheduled", start: "18:00" });

    await turmasService.undoSessionChange(sessionId);
    expect(changes()).toHaveLength(0);
    expect(await sessionOn(judo.id, "2026-09-29")).toMatchObject({ start: "15:00", instructorName: "Sensei" });
    expect(lastAudit()).toContain("desfez a alteração da aula de 29/09/2026 às 15:00 da turma Judô");
  });

  it("trocar só a pessoa mantém o horário alterado; voltar o titular também; igual à grade não grava", async () => {
    const { sensei, mestre, judo, sessionId } = await setup();
    await turmasService.changeSession(sessionId, { start: "18:00", end: "19:00", instructorId: sensei.id });
    await turmasService.substituteInstructor(sessionId, { instructorId: mestre.id });
    expect(await sessionOn(judo.id, "2026-09-29")).toMatchObject({ start: "18:00", instructorName: "Mestre" });

    await turmasService.restorePrimaryInstructor(sessionId);
    expect(await sessionOn(judo.id, "2026-09-29")).toMatchObject({ start: "18:00", instructorName: "Sensei", isSubstitute: false });

    // Salvar com o horario e o titular da grade: a alteracao sai.
    await turmasService.changeSession(sessionId, { start: "15:00", end: "16:00", instructorId: sensei.id });
    expect(changes()).toHaveLength(0);
    await expect(turmasService.undoSessionChange(sessionId)).rejects.toThrow("Esta aula não está alterada.");
  });
});
