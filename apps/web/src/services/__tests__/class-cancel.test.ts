import type { Charge } from "@gestarahub/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { turmasService } from "@/services/classes";
import { createClass, createInstructor, createPlan, createStudent, enrollStudent, resetAcademy } from "@/test/academy";

/**
 * Cancelar a turma (08/12/2026, doc product/11 "Cancelar turma"): encerra todas
 * as matriculas com as escolhas da gaveta e inativa a turma, tudo ou nada.
 * Hoje congelado em 22/09/2026 (terca).
 */

const TUE = { weekday: 2 as const, start: "15:00", end: "16:00" };
const membership = (studentId: string): Charge[] =>
  store.charges.filter((c) => c.kind === "membership" && c.studentId === studentId);
const courseCharges = (studentId: string): Charge[] =>
  store.charges.filter((c) => c.kind === "course" && c.studentId === studentId).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
const classOf = (id: string) => store.classGroups.find((g) => g.id === id);
const enrollmentsOf = (classGroupId: string) => store.enrollments.filter((e) => e.classGroupId === classGroupId);

/** Turma de mensalidade com Pedro (so nela) e Ana (tambem em outra turma). */
async function membershipClass() {
  const teacher = await createInstructor("Sensei");
  const plan = await createPlan("monthly", 15000, "Standard");
  const judo = await createClass({ name: "Judô", instructorId: teacher.id, slots: [TUE] });
  const other = await createClass({ name: "Jiu-jitsu", instructorId: teacher.id, slots: [{ weekday: 4, start: "15:00", end: "16:00" }] });
  const pedro = await enrollStudent({ name: "Pedro", plan, startDate: "2026-09-01" });
  const ana = await enrollStudent({ name: "Ana", plan, startDate: "2026-09-01" });
  await turmasService.enroll({ classGroupId: judo.id, studentId: pedro.id });
  await turmasService.enroll({ classGroupId: judo.id, studentId: ana.id });
  await turmasService.enroll({ classGroupId: other.id, studentId: ana.id });
  return { judo, other, pedro, ana };
}

async function courseClass() {
  const teacher = await createInstructor("Chef");
  return turmasService.create({
    name: "Confeitaria",
    modalityId: teacher.modalityIds?.[0] ?? "",
    instructorId: teacher.id,
    capacity: 10,
    allowDropin: false,
    meetingSlots: [{ weekday: 1, start: "08:00", end: "09:00" }],
    startDate: "2026-09-14",
    endDate: "2026-12-15",
    billingMode: "course",
    coursePriceCents: 80000,
    courseMaxInstallments: 4,
    status: "active",
  });
}
const courseChoice = { priceCents: 80000, installments: 4, firstDueDate: "2026-09-15" };

describe("cancelar turma", () => {
  beforeEach(() => resetAcademy());

  it("encerra todas as matrículas, inativa a turma e só encerra o plano de quem não fica em outra", async () => {
    const { judo, other, pedro, ana } = await membershipClass();
    const result = await turmasService.cancelClass(judo.id, { plan: "end", overdueCharges: "keep" });

    expect(result).toEqual({ canceledEnrollments: 2, plansEnded: 1, canceledCharges: 0 });
    expect(classOf(judo.id)?.status).toBe("inactive");
    expect(enrollmentsOf(judo.id).map((e) => [e.status, e.cancellationReason])).toEqual([
      ["canceled", "Turma cancelada"],
      ["canceled", "Turma cancelada"],
    ]);
    expect(store.clients.find((c) => c.id === pedro.id)?.membershipStatus).toBe("canceled");
    // Ana segue na outra turma: o plano e a matricula dela la continuam.
    expect(store.clients.find((c) => c.id === ana.id)?.membershipStatus).not.toBe("canceled");
    expect(enrollmentsOf(other.id).map((e) => e.status)).toEqual(["active"]);
    expect(store.auditLog.at(-1)?.summary).toContain("cancelou a turma Judô (encerrou 2 matrículas e encerrou 1 plano)");
  });

  it("cancelar as vencidas marca o motivo \"Turma cancelada\" só em quem teve o plano encerrado", async () => {
    const { judo, pedro, ana } = await membershipClass();
    const result = await turmasService.cancelClass(judo.id, { plan: "end", overdueCharges: "cancel" });

    expect(result.canceledCharges).toBe(1);
    expect(membership(pedro.id)[0]).toMatchObject({ status: "canceled", canceledBy: "system", cancelReason: "Turma cancelada" });
    expect(membership(ana.id).every((c) => c.status !== "canceled")).toBe(true);
  });

  it("tudo ou nada: sem a resposta de um aluno, ninguém sai e a turma segue ativa", async () => {
    const { judo } = await membershipClass();
    await expect(turmasService.cancelClass(judo.id, {})).rejects.toMatchObject({
      code: "VALIDATION",
      fields: [{ field: "plan", message: "Escolha o que fazer com o plano." }],
    });
    expect(classOf(judo.id)?.status).toBe("active");
    expect(enrollmentsOf(judo.id).every((e) => e.status === "active")).toBe(true);
  });

  it("curso: as parcelas seguem as escolhas (futuras canceladas, vencida mantida)", async () => {
    const g = await courseClass();
    const bia = await createStudent("Bia");
    await turmasService.enroll({ classGroupId: g.id, studentId: bia.id, course: courseChoice });

    await expect(turmasService.cancelClass(g.id, { futureCharges: "cancel" })).rejects.toMatchObject({
      fields: [{ field: "overdueCharges" }],
    });
    const result = await turmasService.cancelClass(g.id, { futureCharges: "cancel", overdueCharges: "keep" });

    expect(result).toEqual({ canceledEnrollments: 1, plansEnded: 0, canceledCharges: 3 });
    expect(courseCharges(bia.id).map((c) => `${c.dueDate} ${c.status} ${c.cancelReason ?? ""}`.trim())).toEqual([
      "2026-09-15 pending",
      "2026-10-15 canceled Turma cancelada",
      "2026-11-15 canceled Turma cancelada",
      "2026-12-15 canceled Turma cancelada",
    ]);
    expect(store.auditLog.at(-1)?.summary).toContain("cancelou a turma Confeitaria (encerrou 1 matrícula e cancelou 3 cobranças)");
  });

  it("sem escolhas (quem não cuida das cobranças): no curso, só as futuras saem", async () => {
    const g = await courseClass();
    const bia = await createStudent("Bia");
    await turmasService.enroll({ classGroupId: g.id, studentId: bia.id, course: courseChoice });

    const result = await turmasService.cancelClass(g.id);
    expect(result.canceledCharges).toBe(3);
    expect(courseCharges(bia.id)[0].status).not.toBe("canceled");
    expect(classOf(g.id)?.status).toBe("inactive");
  });

  it("a lista de espera sai junto", async () => {
    const teacher = await createInstructor("Sensei");
    const g = await createClass({ name: "Judô", instructorId: teacher.id, slots: [TUE], capacity: 1 });
    await turmasService.enroll({ classGroupId: g.id, studentId: (await createStudent("A")).id });
    await turmasService.addToWaitlist({ classGroupId: g.id, studentId: (await createStudent("B")).id });

    await turmasService.cancelClass(g.id, {});
    expect(store.waitlist.filter((w) => w.classGroupId === g.id).map((w) => w.status)).toEqual(["canceled"]);
  });

  it("turma já inativada ou curso que já terminou não cancela", async () => {
    const { judo } = await membershipClass();
    await turmasService.cancelClass(judo.id, { plan: "keep" });
    await expect(turmasService.cancelClass(judo.id)).rejects.toMatchObject({
      fields: [{ field: "status", message: "Turma já foi inativada." }],
    });

    const ended = await courseClass();
    store.classGroups.find((g) => g.id === ended.id)!.endDate = "2026-09-20";
    await expect(turmasService.cancelClass(ended.id)).rejects.toMatchObject({
      message: "Esta turma já terminou. Para tirar da lista, inative.",
    });
  });
});
