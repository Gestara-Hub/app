import { beforeEach, describe, expect, it } from "vitest";
import { setCurrentActor } from "@/mocks/currentActor";
import { store } from "@/mocks/store";
import { turmasService } from "@/services/classes";
import { clientsServiceImpl } from "@/services/clients";
import { studentSummaryServiceImpl } from "@/services/clients/studentSummaryService";
import { sliceFor } from "@/services/world/registry";
import { checkSlice } from "@/services/world/sliceCheck";
import { createClass, createInstructor, createPlan, createStudent, enrollStudent, resetAcademy } from "@/test/academy";

/**
 * Sobras do smoke de 31/10/2026 (doc technical/19): a lista de alunos do
 * professor e a ficha do aluno saiam do recorte. Aqui o recorte roda contra o
 * espaco inteiro, como no `WORLD_SLICE_CHECK=1`. Hoje: 22/09/2026.
 */

const MON = { weekday: 1 as const, start: "15:00", end: "16:00" };

async function check(name: string, args: unknown[], call: () => Promise<unknown>): Promise<void> {
  const slice = await sliceFor(name);
  if (!slice) throw new Error(`${name} sem recorte`);
  await checkSlice(name, slice, args, call);
}

describe("lista de alunos do professor no recorte", () => {
  beforeEach(async () => {
    resetAcademy();
    const carlos = await createInstructor("Carlos");
    const eva = await createInstructor("Eva");
    const minha = await createClass({ name: "Manhã", instructorId: carlos.id, slots: [MON] });
    const outra = await createClass({ name: "Tarde", instructorId: eva.id, slots: [MON] });
    const ana = await createStudent("Ana");
    const bia = await createStudent("Bia");
    await turmasService.enroll({ classGroupId: minha.id, studentId: ana.id });
    await turmasService.enroll({ classGroupId: outra.id, studentId: bia.id });
    store.users.push({
      id: "usr-carlos", organizationId: store.organization.id, name: "Carlos", email: "carlos@teste.local", profile: "professional",
      professionalId: carlos.id, status: "active", createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
    });
    setCurrentActor({ userId: "usr-carlos", name: "Carlos", profile: "professional" });
  });

  it("lista completa e seletores leem só as turmas dele", async () => {
    await check("clients.list", [], () => clientsServiceImpl.list());
    await check("clients.listOptions", [], () => clientsServiceImpl.listOptions());
    expect((await clientsServiceImpl.list()).map((c) => c.name)).toEqual(["Ana"]);
  });
});

describe("ficha do aluno no recorte", () => {
  beforeEach(() => {
    resetAcademy();
    setCurrentActor({ userId: "usr-ac-ana", name: "Ana Ribeiro", profile: "owner" });
  });

  it("gera só as mensalidades do aluno da ficha", async () => {
    const plan = await createPlan("monthly", 15000);
    const ana = await enrollStudent({ name: "Ana", plan, startDate: "2026-08-01" });
    const bia = await enrollStudent({ name: "Bia", plan, startDate: "2026-08-01" });
    // Mensalidades ainda nao geradas: a ficha da Ana gera as dela, nao as da Bia.
    store.charges = [];
    await check("studentSummary.getStudentSummary", [ana.id], () => studentSummaryServiceImpl.getStudentSummary(ana.id));
    await studentSummaryServiceImpl.getStudentSummary(ana.id);
    expect(store.charges.some((c) => c.studentId === ana.id)).toBe(true);
    expect(store.charges.some((c) => c.studentId === bia.id)).toBe(false);
  });
});
