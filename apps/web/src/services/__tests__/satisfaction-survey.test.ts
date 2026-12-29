import type { Client, SatisfactionSurvey } from "@gestarahub/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { communicationService } from "@/services/communication";
import { remindersService } from "@/services/communication/remindersService";
import { communicationSlices } from "@/services/communication/communicationSlices";
import { checkSlice } from "@/services/world/sliceCheck";
import { turmasService } from "@/services/classes";
import { buildReminders } from "@/lib/messages/reminders";
import {
  cleanSurveyAnswer,
  npsGroupOf,
  npsOf,
  satisfactionRounds,
  surveyEligibility,
} from "@/services/communication/satisfactionRules";
import { createClass, createInstructor, createStudent, resetAcademy } from "@/test/academy";

const TODAY = "2026-12-28";

describe("regras da pesquisa (doc product/37)", () => {
  it("NPS e grupos", () => {
    expect([10, 9, 8, 7, 6, 0].map(npsGroupOf)).toEqual(["promoter", "promoter", "passive", "passive", "detractor", "detractor"]);
    expect(npsOf([])).toBeUndefined();
    expect(npsOf([10, 9, 8, 3])).toBe(25);
    expect(npsOf([2, 3])).toBe(-100);
  });

  it("quem recebe: 60 dias de matrícula, 90 dias entre pesquisas e WhatsApp autorizado", () => {
    expect(surveyEligibility({ reachable: true }, TODAY)).toBeNull();
    expect(surveyEligibility({ enrolledSince: "2026-10-01", reachable: true }, TODAY)).toBe("eligible");
    expect(surveyEligibility({ enrolledSince: "2026-11-15", reachable: true }, TODAY)).toBe("tooNew");
    expect(surveyEligibility({ enrolledSince: "2026-10-01", reachable: false }, TODAY)).toBe("noContact");
    expect(surveyEligibility({ enrolledSince: "2026-10-01", reachable: true, lastSurveyOn: "2026-11-01" }, TODAY)).toBe("recent");
  });

  it("resposta: nota inteira de 0 a 10 e comentário aparado", () => {
    expect(cleanSurveyAnswer(11, "")).toBeNull();
    expect(cleanSurveyAnswer(7.5, "")).toBeNull();
    expect(cleanSurveyAnswer("8", "")).toBeNull();
    expect(cleanSurveyAnswer(8, "  ")).toEqual({ score: 8 });
    expect(cleanSurveyAnswer(3, " Mais horários ")).toEqual({ score: 3, comment: "Mais horários" });
  });

  it("rodadas: a mais nova primeiro, com NPS, grupos e abertas", () => {
    const base = { organizationId: "o", code: "x", recipient: "student" as const, updatedAt: "" };
    const surveys: SatisfactionSurvey[] = [
      { ...base, id: "1", roundId: "r1", studentId: "a", createdAt: "2026-09-01T10:00:00Z", expiresAt: "2026-09-15T10:00:00Z", answeredAt: "2026-09-02T10:00:00Z", score: 10 },
      { ...base, id: "2", roundId: "r2", studentId: "a", createdAt: "2026-12-20T10:00:00Z", expiresAt: "2027-01-03T10:00:00Z", answeredAt: "2026-12-21T10:00:00Z", score: 4, comment: "Turma cheia" },
      { ...base, id: "3", roundId: "r2", studentId: "b", createdAt: "2026-12-20T10:00:00Z", expiresAt: "2027-01-03T10:00:00Z" },
    ];
    const rounds = satisfactionRounds(surveys, (id) => (id === "a" ? "Ana" : "Bia"), new Date("2026-12-28T12:00:00Z"));
    expect(rounds.map((r) => [r.roundId, r.invited, r.answered, r.nps, r.detractors, r.open])).toEqual([
      ["r2", 2, 1, -100, 1, 1],
      ["r1", 1, 1, 100, 0, 0],
    ]);
    expect(rounds[0].answers[0]).toMatchObject({ studentName: "Ana", score: 4, group: "detractor", comment: "Turma cheia" });
  });
});

describe("rodada, Para fazer hoje e nota baixa", () => {
  let bia: Client;
  let caio: Client;
  beforeEach(async () => {
    resetAcademy();
    store.organization.subscription = { tier: "pro" };
    const jiu = await createClass({
      name: "Jiu-Jitsu Noite",
      instructorId: (await createInstructor("Carlos")).id,
      slots: [{ weekday: 1, start: "19:00", end: "20:00" }],
    });
    bia = await createStudent("Bia");
    caio = await createStudent("Caio");
    for (const s of [bia, caio]) {
      await turmasService.enroll({ classGroupId: jiu.id, studentId: s.id });
      Object.assign(store.clients.find((c) => c.id === s.id)!, { phone: "+5511999990000", whatsappConsentStatus: "granted" });
    }
    // Hoje nos testes: 22/09/2026. Bia matriculada ha 3 meses; Caio ha pouco.
    store.enrollments.find((e) => e.studentId === bia.id)!.enrolledAt = "2026-06-01T10:00:00.000Z";
  });

  it("fora do Pro, recusa", async () => {
    store.organization.subscription = { tier: "free" };
    await expect(communicationService.previewSatisfactionRound()).rejects.toThrow();
  });

  it("prévia, envio assistido, item no Para fazer hoje e resposta com nota baixa", async () => {
    expect(await communicationService.previewSatisfactionRound()).toMatchObject({ eligible: 1, tooNew: 1, mode: "assisted" });
    await checkSlice("communication.previewSatisfactionRound", communicationSlices.previewSatisfactionRound, [], () =>
      communicationService.previewSatisfactionRound(),
    );
    const result = await communicationService.startSatisfactionRound();
    expect(result).toMatchObject({ invited: 1, queued: 0 });
    const survey = store.satisfactionSurveys!.find((s) => s.studentId === bia.id)!;
    expect(survey.code).toMatch(/^[a-z0-9]{24}$/);
    // Segunda rodada no mesmo dia: Bia acabou de receber.
    await expect(communicationService.startSatisfactionRound()).rejects.toThrow("Nenhum aluno");

    const src = await remindersService.getReminderSources();
    await checkSlice("communication.getReminderSources", communicationSlices.getReminderSources, [], () => remindersService.getReminderSources());
    const send = buildReminders(src, { today: "2026-09-22" }).find((g) => g.key === "survey_send");
    expect(send?.items.map((i) => [i.studentName, i.trigger, i.values.link_pagamento?.endsWith(`/p/s/${survey.code}`)])).toEqual([
      ["Bia", "satisfaction_survey", true],
    ]);

    // Respondeu 3: sai do envio e vira "nota baixa para conversar".
    Object.assign(survey, { score: 3, comment: "Faltam horários de manhã", answeredAt: new Date().toISOString() });
    const after = buildReminders(await remindersService.getReminderSources(), { today: "2026-09-22" });
    expect(after.find((g) => g.key === "survey_send")).toBeUndefined();
    const low = after.find((g) => g.key === "survey_low_score");
    expect(low?.items.map((i) => [i.studentName, i.detail])).toEqual([["Bia", 'Nota 3 · "Faltam horários de manhã"']]);

    const rounds = await communicationService.listSatisfactionRounds();
    expect(rounds[0]).toMatchObject({ invited: 1, answered: 1, nps: -100, detractors: 1 });
    await checkSlice("communication.listSatisfactionRounds", communicationSlices.listSatisfactionRounds, [], () =>
      communicationService.listSatisfactionRounds(),
    );
  });

  it("o professor não vê os grupos da pesquisa", async () => {
    await communicationService.startSatisfactionRound();
    const { setCurrentActor } = await import("@/services/world/actor");
    setCurrentActor({ userId: "u-prof", name: "Prof", profile: "professional" });
    const src = await remindersService.getReminderSources();
    setCurrentActor(null);
    expect(src.surveyInvites).toBeUndefined();
  });
});
