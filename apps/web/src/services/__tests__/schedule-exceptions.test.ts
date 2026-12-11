import type { ClassGroupView, ProfessionalView } from "@gestarahub/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { billingService, packagesService } from "@/services/billing";
import { remindersService } from "@/services/communication/remindersService";
import { teacherPayService } from "@/services/finance";
import { turmasService } from "@/services/classes";
import { createClass, createInstructor, createStudent, resetAcademy, sellPackageFrom, sessionIdOf } from "@/test/academy";

/**
 * Excecoes de calendario (doc product/32, etapa 1): cancelar uma aula, parar
 * uma turma, ausencia de quem da a aula, feriado e recesso sao a mesma excecao.
 * Hoje congelado em 22/09/2026 (terca).
 */

const TUE = { weekday: 2 as const, start: "15:00", end: "16:00" };
const THU = { weekday: 4 as const, start: "15:00", end: "16:00" };
const exceptions = () => store.scheduleExceptions ?? [];
const lastAudit = () => (store.auditLog.at(-1)?.summary ?? "").replace(/ /g, " ");

async function sessionsOn(dateFrom: string, dateTo = dateFrom) {
  return (await turmasService.listSessions({ dateFrom, dateTo })).map((s) => `${s.className} ${s.date} ${s.status}`);
}

/** Judô (ter 15h, Sensei) e Karatê (ter 17h e qui 15h, Mestre), as duas desde 14/09. */
async function academy(): Promise<{ sensei: ProfessionalView; mestre: ProfessionalView; judo: ClassGroupView; karate: ClassGroupView }> {
  const sensei = await createInstructor("Sensei");
  const mestre = await createInstructor("Mestre");
  const judo = await createClass({ name: "Judô", instructorId: sensei.id, slots: [TUE] });
  const karate = await createClass({
    name: "Karatê",
    instructorId: mestre.id,
    slots: [{ weekday: 2, start: "17:00", end: "18:00" }, THU],
  });
  return { sensei, mestre, judo, karate };
}

describe("cancelar uma aula", () => {
  beforeEach(() => resetAcademy());

  it("só aquela data fica cancelada; as semanas seguintes seguem normais", async () => {
    const { judo } = await academy();
    const result = await turmasService.createScheduleException({
      scope: "session",
      classGroupId: judo.id,
      sessionStart: "15:00",
      startDate: "2026-09-29",
      endDate: "2026-09-29",
      reason: "Professor doente",
    });

    expect(result.sessionsCount).toBe(1);
    expect(result.exception).toMatchObject({ scope: "session", kind: "no_class", targetLabel: "Judô · 15:00", sessionsCount: 1 });
    const list = await turmasService.listSessions({ classGroupId: judo.id, dateFrom: "2026-09-22", dateTo: "2026-10-06" });
    expect(list.map((s) => `${s.date} ${s.status}`)).toEqual(["2026-09-22 scheduled", "2026-09-29 canceled", "2026-10-06 scheduled"]);
    expect(list[1].cancellation).toMatchObject({ scope: "session", reason: "Professor doente" });
    expect(lastAudit()).toContain("cancelou a aula de 29/09/2026 às 15:00 da turma Judô (motivo: Professor doente)");
  });

  it("a reserva sai, a avulsa em aberto é cancelada pelo sistema e a paga fica paga para decidir", async () => {
    const { judo } = await academy();
    const sessionId = sessionIdOf(judo.id, "2026-09-29", "15:00");
    const open = await createStudent("Aberto");
    const paid = await createStudent("Pago");
    const trial = await createStudent("Experimental");
    await turmasService.reserveSession({ classGroupId: judo.id, sessionId, studentId: open.id });
    const paidReservation = await turmasService.reserveSession({ classGroupId: judo.id, sessionId, studentId: paid.id });
    await turmasService.reserveSession({ classGroupId: judo.id, sessionId, studentId: trial.id, kind: "trial" });
    await billingService.markPaid(paidReservation.chargeId!, "pix");

    const input = { scope: "session" as const, classGroupId: judo.id, sessionStart: "15:00", startDate: "2026-09-29", endDate: "2026-09-29" };
    const preview = await turmasService.previewScheduleException(input);
    expect(preview).toMatchObject({ sessionsCount: 1, reservationsCount: 3, openDropinCharges: 1, studentsCount: 3 });
    expect(preview.paidDropins).toEqual([
      expect.objectContaining({ chargeId: paidReservation.chargeId, studentName: "Pago", className: "Judô", date: "2026-09-29", amountCents: 4000 }),
    ]);
    // A previa nao grava nada.
    expect(exceptions()).toHaveLength(0);
    expect(store.reservations.every((r) => r.status === "reserved")).toBe(true);

    const result = await turmasService.createScheduleException(input);
    expect(result.paidDropins).toHaveLength(1);
    expect(store.reservations.filter((r) => r.sessionId === sessionId).map((r) => r.status)).toEqual(["canceled", "canceled", "canceled"]);
    const charges = store.charges.filter((c) => c.sessionId === sessionId);
    expect(charges.find((c) => c.studentId === open.id)).toMatchObject({ status: "canceled", canceledBy: "system", notes: "Aula cancelada" });
    expect(charges.find((c) => c.studentId === paid.id)).toMatchObject({ status: "paid" });
    expect(lastAudit()).toContain("tirou 3 reservas; cancelou 1 aula avulsa em aberto");
  });

  it("aula já dada: a chamada é apagada e a aula volta para o pacote", async () => {
    const sensei = await createInstructor("Sensei");
    const group = await turmasService.create({
      name: "Pilates",
      modalityId: sensei.modalityIds?.[0] ?? "",
      instructorId: sensei.id,
      capacity: 10,
      allowDropin: false,
      meetingSlots: [{ weekday: 1, start: "08:00", end: "09:00" }],
      startDate: "2026-09-14",
      billingMode: "package",
      status: "active",
    });
    const lia = await createStudent("Lia");
    const pkg = await packagesService.createPackage({ name: "10 aulas", lessons: 10, priceCents: 50000, modalityIds: [], absenceConsumes: true, status: "active" });
    const sold = await sellPackageFrom({ studentId: lia.id, packageId: pkg.id, priceCents: 50000, installments: 1, firstDueDate: "2026-09-22" });
    await turmasService.enroll({ classGroupId: group.id, studentId: lia.id });
    const sessionId = sessionIdOf(group.id, "2026-09-21", "08:00");
    await turmasService.markAttendance({ sessionId, studentId: lia.id, status: "present" });
    expect(store.studentPackages.find((p) => p.id === sold.id)?.usages).toHaveLength(1);

    const result = await turmasService.createScheduleException({
      scope: "session",
      classGroupId: group.id,
      sessionStart: "08:00",
      startDate: "2026-09-21",
      endDate: "2026-09-21",
    });

    expect(result).toMatchObject({ markedSessions: 1, packageLessonsReturned: 1 });
    expect(store.attendances.filter((a) => a.sessionId === sessionId)).toHaveLength(0);
    expect(store.studentPackages.find((p) => p.id === sold.id)?.usages).toHaveLength(0);
    expect(lastAudit()).toContain("apagou a chamada de 1 aula; devolveu 1 aula de pacote");
  });

  it("aula cancelada não aceita chamada nem reserva, e cancelar duas vezes é recusado", async () => {
    const { judo } = await academy();
    const student = await createStudent("Bia");
    await turmasService.enroll({ classGroupId: judo.id, studentId: student.id });
    const input = { scope: "session" as const, classGroupId: judo.id, sessionStart: "15:00", startDate: "2026-09-22", endDate: "2026-09-22" };
    await turmasService.createScheduleException(input);
    const sessionId = sessionIdOf(judo.id, "2026-09-22", "15:00");

    await expect(turmasService.markAttendance({ sessionId, studentId: student.id, status: "present" })).rejects.toMatchObject({
      code: "VALIDATION",
      message: "Esta aula foi cancelada. Para usar, reative a aula.",
    });
    const other = await createStudent("Avulso");
    await expect(turmasService.reserveSession({ classGroupId: judo.id, sessionId, studentId: other.id })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(turmasService.createScheduleException(input)).rejects.toMatchObject({ message: "Esta aula já está cancelada." });
    expect(exceptions()).toHaveLength(1);
  });

  it("reativar aula tira a exceção e a aula volta ao calendário", async () => {
    const { judo } = await academy();
    await turmasService.createScheduleException({ scope: "session", classGroupId: judo.id, sessionStart: "15:00", startDate: "2026-09-29", endDate: "2026-09-29" });
    const sessionId = sessionIdOf(judo.id, "2026-09-29", "15:00");

    const detail = await turmasService.restoreSession(sessionId);
    expect(detail.status).toBe("scheduled");
    expect(exceptions()).toHaveLength(0);
    expect(lastAudit()).toContain("reativou a aula de 29/09/2026 às 15:00 da turma Judô");
    await expect(turmasService.restoreSession(sessionId)).rejects.toMatchObject({ message: "Esta aula não está cancelada." });
  });

  it("aula que não existe na grade é recusada", async () => {
    const { judo } = await academy();
    await expect(
      turmasService.createScheduleException({ scope: "session", classGroupId: judo.id, sessionStart: "15:00", startDate: "2026-09-30", endDate: "2026-09-30" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("feriado e recesso (espaço todo)", () => {
  beforeEach(() => resetAcademy());

  it("fecha todas as aulas do dia com as mesmas regras de cancelar aula", async () => {
    const { judo } = await academy();
    const dropin = await createStudent("Avulso");
    await turmasService.reserveSession({ classGroupId: judo.id, sessionId: sessionIdOf(judo.id, "2026-09-29", "15:00"), studentId: dropin.id });

    const result = await turmasService.createScheduleException({ scope: "space", startDate: "2026-09-29", endDate: "2026-09-29", reason: "Feriado municipal" });

    expect(result).toMatchObject({ sessionsCount: 2, reservationsCount: 1, openDropinCharges: 1 });
    expect(result.classes).toEqual([
      { classGroupId: judo.id, className: "Judô", sessionsCount: 1 },
      expect.objectContaining({ className: "Karatê", sessionsCount: 1 }),
    ]);
    expect(await sessionsOn("2026-09-29")).toEqual(["Judô 2026-09-29 canceled", "Karatê 2026-09-29 canceled"]);
    expect(await sessionsOn("2026-10-01")).toEqual(["Karatê 2026-10-01 scheduled"]);
    expect(store.charges.find((c) => c.studentId === dropin.id)).toMatchObject({ status: "canceled", notes: "Aula cancelada" });
    expect(lastAudit()).toContain("fechou o espaço em 29/09/2026 (motivo: Feriado municipal; 2 aulas");
  });

  it("a turma que abre no feriado: reativar a aula mantém só ela, e cancelar de novo volta ao feriado", async () => {
    const { judo } = await academy();
    await turmasService.createScheduleException({ scope: "space", startDate: "2026-09-29", endDate: "2026-09-29", reason: "Feriado" });
    const sessionId = sessionIdOf(judo.id, "2026-09-29", "15:00");

    await turmasService.restoreSession(sessionId);
    expect(await sessionsOn("2026-09-29")).toEqual(["Judô 2026-09-29 scheduled", "Karatê 2026-09-29 canceled"]);
    expect(exceptions().map((e) => `${e.scope} ${e.kind}`)).toEqual(["space no_class", "session keep_class"]);
    // A aula mantida nao entra na lista de dias sem aula.
    expect((await turmasService.listScheduleExceptions()).map((e) => `${e.scope} ${e.sessionsCount}`)).toEqual(["space 1"]);

    await turmasService.createScheduleException({ scope: "session", classGroupId: judo.id, sessionStart: "15:00", startDate: "2026-09-29", endDate: "2026-09-29" });
    expect(await sessionsOn("2026-09-29")).toEqual(["Judô 2026-09-29 canceled", "Karatê 2026-09-29 canceled"]);
    expect(exceptions().map((e) => `${e.scope} ${e.kind}`)).toEqual(["space no_class", "session no_class"]);
  });

  it("remover o feriado leva junto a aula mantida: um feriado posto depois fecha todas", async () => {
    const { judo } = await academy();
    const holiday = { scope: "space" as const, startDate: "2026-09-29", endDate: "2026-09-29" };
    const { exception } = await turmasService.createScheduleException(holiday);
    await turmasService.restoreSession(sessionIdOf(judo.id, "2026-09-29", "15:00"));

    await turmasService.removeScheduleException(exception.id);
    expect(exceptions()).toHaveLength(0);
    await turmasService.createScheduleException(holiday);
    expect(await sessionsOn("2026-09-29")).toEqual(["Judô 2026-09-29 canceled", "Karatê 2026-09-29 canceled"]);
  });

  it("período: recesso de vários dias cancela as aulas de todos eles", async () => {
    await academy();
    const result = await turmasService.createScheduleException({ scope: "space", startDate: "2026-09-28", endDate: "2026-10-04", reason: "Recesso" });
    expect(result).toMatchObject({ sessionsCount: 3, firstDate: "2026-09-29", lastDate: "2026-10-01" });
    expect((await sessionsOn("2026-09-22", "2026-10-06")).filter((s) => s.endsWith("canceled"))).toHaveLength(3);
  });

  it("data já fechada é recusada; dia sem aula nenhuma pode ser fechado", async () => {
    await academy();
    const holiday = { scope: "space" as const, startDate: "2026-09-29", endDate: "2026-09-29" };
    await turmasService.createScheduleException(holiday);
    await expect(turmasService.createScheduleException(holiday)).rejects.toMatchObject({
      fields: [{ field: "startDate", message: "As aulas deste período já estão sem acontecer." }],
    });
    // Domingo sem aula: fecha mesmo assim (vale para turma criada depois).
    const sunday = await turmasService.createScheduleException({ scope: "space", startDate: "2026-10-04", endDate: "2026-10-04" });
    expect(sunday.sessionsCount).toBe(0);
    await expect(turmasService.createScheduleException({ scope: "space", startDate: "2026-10-04", endDate: "2026-10-04" })).rejects.toMatchObject({
      fields: [{ field: "startDate", message: "O espaço já está fechado nessas datas." }],
    });
  });

  it("remover o dia sem aula devolve as aulas ao calendário", async () => {
    await academy();
    const { exception } = await turmasService.createScheduleException({ scope: "space", startDate: "2026-09-29", endDate: "2026-09-29" });
    await turmasService.removeScheduleException(exception.id);
    expect(await sessionsOn("2026-09-29")).toEqual(["Judô 2026-09-29 scheduled", "Karatê 2026-09-29 scheduled"]);
    expect(lastAudit()).toContain("removeu o dia sem aula (Espaço todo, em 29/09/2026): 2 aulas voltam a acontecer");
    await expect(turmasService.removeScheduleException(exception.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("datas inválidas e período longo demais são recusados", async () => {
    await academy();
    await expect(turmasService.createScheduleException({ scope: "space", startDate: "2026-10-05", endDate: "2026-10-01" })).rejects.toMatchObject({
      fields: [{ field: "endDate", message: "A data final vem depois da inicial." }],
    });
    await expect(turmasService.createScheduleException({ scope: "space", startDate: "2026-10-01", endDate: "2027-12-01" })).rejects.toMatchObject({
      fields: [{ field: "endDate", message: "O período pode ter até 1 ano." }],
    });
  });
});

describe("turma parada e ausência de quem dá a aula", () => {
  beforeEach(() => resetAcademy());

  it("turma parada por duas semanas: só as aulas dela", async () => {
    const { karate } = await academy();
    const result = await turmasService.createScheduleException({ scope: "class", classGroupId: karate.id, startDate: "2026-09-28", endDate: "2026-10-11" });
    expect(result.sessionsCount).toBe(4);
    expect(result.exception.targetLabel).toBe("Karatê");
    expect((await sessionsOn("2026-09-28", "2026-10-11")).filter((s) => s.endsWith("canceled")).every((s) => s.startsWith("Karatê"))).toBe(true);
    expect((await sessionsOn("2026-09-28", "2026-10-11")).filter((s) => s.startsWith("Judô"))).toEqual([
      "Judô 2026-09-29 scheduled",
      "Judô 2026-10-06 scheduled",
    ]);
    expect(lastAudit()).toContain("deixou a turma Karatê sem aula de 28/09/2026 a 11/10/2026 (4 aulas)");
  });

  it("turma sem aula no período é recusada", async () => {
    const { judo } = await academy();
    await expect(
      turmasService.createScheduleException({ scope: "class", classGroupId: judo.id, startDate: "2026-09-30", endDate: "2026-10-02" }),
    ).rejects.toMatchObject({ fields: [{ field: "startDate", message: "A turma não tem aula neste período." }] });
  });

  it("ausência de quem dá a aula: as aulas dele ficam sem acontecer; com substituto, a aula acontece", async () => {
    const { sensei, mestre, judo } = await academy();
    await turmasService.createScheduleException({ scope: "instructor", instructorId: mestre.id, startDate: "2026-09-28", endDate: "2026-10-04", reason: "Atestado" });
    expect(await sessionsOn("2026-09-29", "2026-10-01")).toEqual([
      "Judô 2026-09-29 scheduled",
      "Karatê 2026-09-29 canceled",
      "Karatê 2026-10-01 canceled",
    ]);
    expect(lastAudit()).toContain("deixou as aulas de Mestre sem acontecer de 28/09/2026 a 04/10/2026 (motivo: Atestado; 2 aulas)");

    // O Sensei assume a aula de quinta: ela deixa de ser do Mestre e volta a acontecer.
    const thursday = store.classGroups.find((g) => g.name === "Karatê")!;
    await turmasService.substituteInstructor(sessionIdOf(thursday.id, "2026-10-01", "15:00"), { instructorId: sensei.id });
    expect(await sessionsOn("2026-10-01")).toEqual(["Karatê 2026-10-01 scheduled"]);
    expect(judo.id).toBeTruthy();
  });
});

describe("quem lê as aulas enxerga a mesma coisa", () => {
  beforeEach(() => resetAcademy());

  it("pagamento por aula: a aula cancelada sai da conta", async () => {
    const teacher = await createInstructor("Carlos");
    const group = await createClass({
      instructorId: teacher.id,
      startDate: "2026-09-01",
      slots: [
        { weekday: 1, start: "17:00", end: "18:00" },
        { weekday: 3, start: "17:00", end: "18:00" },
      ],
    });
    await teacherPayService.saveRule(teacher.id, { components: [{ kind: "per_session", amountCents: 6000 }], startCompetence: "2026-09" });
    const linesOf = async () =>
      (await teacherPayService.listPayouts("2026-09")).find((p) => p.professionalId === teacher.id)?.lines.map((l) => `${l.quantity} ${l.amountCents}`);
    // Ate hoje (ter 22/09) foram dadas 6 aulas: 02, 07, 09, 14, 16 e 21/09.
    expect(await linesOf()).toEqual(["6 36000"]);

    await turmasService.createScheduleException({ scope: "session", classGroupId: group.id, sessionStart: "17:00", startDate: "2026-09-16", endDate: "2026-09-16" });
    expect(await linesOf()).toEqual(["5 30000"]);
  });

  it("mês já fechado no pagamento: a prévia avisa e o fechamento não muda", async () => {
    const teacher = await createInstructor("Carlos");
    const group = await createClass({ instructorId: teacher.id, startDate: "2026-08-01", slots: [{ weekday: 1, start: "17:00", end: "18:00" }] });
    await teacherPayService.saveRule(teacher.id, { components: [{ kind: "per_session", amountCents: 6000 }], startCompetence: "2026-08" });
    const closed = await teacherPayService.closePayout(teacher.id, "2026-08");
    const total = closed.totalCents;

    const preview = await turmasService.previewScheduleException({ scope: "session", classGroupId: group.id, sessionStart: "17:00", startDate: "2026-08-10", endDate: "2026-08-10" });
    expect(preview.closedPayoutSessions).toBe(1);
    await turmasService.createScheduleException({ scope: "session", classGroupId: group.id, sessionStart: "17:00", startDate: "2026-08-10", endDate: "2026-08-10" });
    expect(store.teacherPayouts.find((p) => p.id === closed.payout!.id)?.totalCents).toBe(total);
  });

  it("chamada de ontem em aberto não cobra aula cancelada", async () => {
    const teacher = await createInstructor("Carlos");
    const group = await createClass({ name: "Boxe", instructorId: teacher.id, slots: [{ weekday: 1, start: "17:00", end: "18:00" }] });
    const student = await createStudent("Leo");
    await turmasService.enroll({ classGroupId: group.id, studentId: student.id });
    // A matricula de hoje nao vale ontem: recua para a aula de 21/09 ter aluno.
    store.enrollments[0].enrolledAt = "2026-09-14T12:00:00.000Z";
    const openCalls = async () => (await remindersService.getReminderSources()).openRollCalls.map((c) => c.title);
    expect(await openCalls()).toEqual(["Boxe"]);

    await turmasService.createScheduleException({ scope: "session", classGroupId: group.id, sessionStart: "17:00", startDate: "2026-09-21", endDate: "2026-09-21" });
    expect(await openCalls()).toEqual([]);
  });

  it("quem dá a aula fica livre para substituir no horário da aula cancelada", async () => {
    const { sensei, karate, judo } = await academy();
    const karateTue = sessionIdOf(karate.id, "2026-09-29", "17:00");
    // Segunda turma do Sensei no mesmo horario do Karate de terca.
    const kids = await createClass({ name: "Judô Kids", instructorId: sensei.id, slots: [{ weekday: 2, start: "17:00", end: "18:00" }] });
    await expect(turmasService.substituteInstructor(karateTue, { instructorId: sensei.id })).rejects.toMatchObject({
      code: "CLASS_SCHEDULE_CONFLICT",
    });

    await turmasService.createScheduleException({ scope: "session", classGroupId: kids.id, sessionStart: "17:00", startDate: "2026-09-29", endDate: "2026-09-29" });
    const detail = await turmasService.substituteInstructor(karateTue, { instructorId: sensei.id });
    expect(detail.isSubstitute).toBe(true);
    // Reativar a aula cancelada agora bate com a substituicao.
    await expect(turmasService.restoreSession(sessionIdOf(kids.id, "2026-09-29", "17:00"))).rejects.toMatchObject({
      code: "CLASS_SCHEDULE_CONFLICT",
    });
    expect(judo.id).toBeTruthy();
  });
});
