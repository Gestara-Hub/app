import type { ClassGroupView, Client } from "@gestarahub/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { clientsService } from "@/services/clients";
import { turmasService } from "@/services/classes";
import { remindersService } from "@/services/communication/remindersService";
import { clientSlices } from "@/services/clients/clientSlices";
import { checkSlice } from "@/services/world/sliceCheck";
import { communicationSlices } from "@/services/communication/communicationSlices";
import { formerStudentOf } from "@/services/clients/formerStudentRules";
import { buildReminders } from "@/lib/messages/reminders";
import { createClass, createInstructor, createStudent, resetAcademy } from "@/test/academy";

const TODAY = "2026-12-28";

describe("formerStudentOf (ex-aluno, doc product/36)", () => {
  const left = (endedOn: string, extra: object = {}) => ({ status: "canceled", endedOn, ...extra });

  it("saiu entre 30 e 180 dias, com o motivo", () => {
    expect(formerStudentOf({ studentId: "a", enrollments: [left("2026-11-20", { cancellationReason: "Mudou de horário" })], packageInUse: false }, TODAY)).toEqual({
      studentId: "a",
      leftOn: "2026-11-20",
      daysAway: 38,
      reason: "Mudou de horário",
    });
  });

  it("cedo demais, tarde demais, troca de turma, matrícula ativa ou pacote em uso não contam", () => {
    const of = (enrollments: object[], packageInUse = false) => formerStudentOf({ studentId: "a", enrollments: enrollments as never, packageInUse }, TODAY);
    expect(of([left("2026-12-10")])).toBeNull();
    expect(of([left("2026-05-01")])).toBeNull();
    expect(of([left("2026-11-20", { movedToClassGroupId: "g2" })])).toBeNull();
    expect(of([left("2026-11-20"), { status: "active" }])).toBeNull();
    expect(of([left("2026-11-20")], true)).toBeNull();
  });

  it("vale a saída mais recente", () => {
    expect(formerStudentOf({ studentId: "a", enrollments: [left("2026-06-01"), left("2026-12-20")] as never, packageInUse: false }, TODAY)).toBeNull();
  });
});

describe("listFormer, filtro Ex-alunos e lembrete", () => {
  let jiu: ClassGroupView;
  let bia: Client;
  beforeEach(async () => {
    resetAcademy();
    jiu = await createClass({
      name: "Jiu-Jitsu Noite",
      instructorId: (await createInstructor("Carlos")).id,
      slots: [{ weekday: 1, start: "19:00", end: "20:00" }],
    });
    bia = await createStudent("Bia");
    await turmasService.enroll({ classGroupId: jiu.id, studentId: bia.id });
    const enrollment = store.enrollments.find((e) => e.studentId === bia.id)!;
    // Hoje nos testes: 22/09/2026. Saiu ha 40 dias.
    Object.assign(enrollment, { status: "canceled", canceledAt: "2026-08-13T15:00:00.000Z", cancellationReason: "Mudou de cidade" });
    Object.assign(store.clients.find((c) => c.id === bia.id)!, { status: "inactive", whatsappConsentStatus: "granted" });
  });

  it("fora do Pro, vazio", async () => {
    store.organization.subscription = { tier: "free" };
    expect(await clientsService.listFormer()).toEqual([]);
  });

  it("no Pro, lista, filtra e vira lembrete com o motivo", async () => {
    store.organization.subscription = { tier: "pro" };
    const former = await clientsService.listFormer();
    expect(former).toEqual([{ studentId: bia.id, leftOn: "2026-08-13", daysAway: 40, reason: "Mudou de cidade" }]);
    const page = await clientsService.listPaginated({ former: true });
    expect(page.items.map((c) => c.id)).toEqual([bia.id]);
    await checkSlice("clients.listFormer", clientSlices.listFormer, [], () => clientsService.listFormer());
    await checkSlice("clients.listPaginated", clientSlices.listPaginated, [{ former: true }], () => clientsService.listPaginated({ former: true }));

    const src = await remindersService.getReminderSources();
    const group = buildReminders(src, { today: "2026-09-22" }).find((g) => g.key === "win_back");
    expect(group?.items.map((i) => [i.studentName, i.detail, i.trigger])).toEqual([["Bia", "Saiu há 40 dias · Mudou de cidade", "win_back"]]);
    expect(group?.href).toBe("/clients?former=1");
    await checkSlice("communication.getReminderSources", communicationSlices.getReminderSources, [], () => remindersService.getReminderSources());
  });

  it("sem autorização do WhatsApp, fica fora do lembrete", async () => {
    store.organization.subscription = { tier: "pro" };
    store.clients.find((c) => c.id === bia.id)!.whatsappConsentStatus = "unknown";
    const src = await remindersService.getReminderSources();
    expect(src.formerStudents).toEqual([]);
  });
});
