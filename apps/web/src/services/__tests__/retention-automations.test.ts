import type { ClassGroupView, Client, StudentPackage } from "@gestarahub/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { store } from "@/mocks/store";
import { clientsService } from "@/services/clients";
import { turmasService } from "@/services/classes";
import { communicationService } from "@/services/communication";
import { runRetentionAutomations } from "@/services/communication/retentionAutomations";
import { retentionAutomationsSlice } from "@/services/communication/retentionAutomationsCron";
import { checkSlice } from "@/services/world/sliceCheck";
import { ACADEMY_ORG, createClass, createInstructor, resetAcademy, sessionIdOf } from "@/test/academy";

// Hoje (22/09/2026) e terca. Jiu-Jitsu: seg e qua 19h (14, 16, 21/09).
const TODAY = "2026-09-22";
const MON = { weekday: 1 as const, start: "19:00", end: "20:00" };
const WED = { weekday: 3 as const, start: "19:00", end: "20:00" };

let jiu: ClassGroupView;

function at(time: string, date = TODAY) {
  vi.setSystemTime(new Date(`${date}T${time}:00`));
}

async function student(name: string, extra: Partial<Client> = {}): Promise<Client> {
  const created = await clientsService.create({
    name,
    phone: extra.phone ?? "11977770000",
    birthDate: extra.birthDate ?? "1995-05-10",
    whatsappConsentStatus: extra.whatsappConsentStatus ?? "granted",
    ...(extra.guardians ? { guardians: extra.guardians } : {}),
    status: "active",
  });
  return created;
}

async function absentThreeTimes(s: Client, dates = ["2026-09-14", "2026-09-16", "2026-09-21"]) {
  await turmasService.enroll({ classGroupId: jiu.id, studentId: s.id });
  for (const date of dates) {
    await turmasService.markAttendance({ sessionId: sessionIdOf(jiu.id, date, "19:00"), studentId: s.id, status: "absent" });
  }
}

async function connectOfficial() {
  store.organization.subscription = { tier: "pro" };
  store.unit.phone = "1133334444";
  await communicationService.connectOfficial();
}

const logsOf = (trigger: string) => store.messageLogs.filter((l) => l.trigger === trigger);
const template = (trigger: string) => store.messageTemplates!.find((t) => t.trigger === trigger)!;

function lastLessonPackage(studentId: string): StudentPackage {
  const pkg = {
    id: `pkg-${studentId}`,
    organizationId: ACADEMY_ORG,
    studentId,
    packageId: "lp-10",
    name: "10 aulas",
    lessonsTotal: 10,
    lessonsUsed: 9,
    purchasedAt: "2026-09-01",
    modalityIds: [],
    absenceConsumes: false,
    status: "active",
    chargeIds: [],
    usages: [],
    createdAt: "2026-09-01T10:00:00.000Z",
    updatedAt: "2026-09-01T10:00:00.000Z",
  } as unknown as StudentPackage;
  store.studentPackages.push(pkg);
  return pkg;
}

function eventTomorrow(studentIds: string[]) {
  const s = store as unknown as Record<string, unknown[]>;
  s.events = [...(s.events ?? []), { id: "ev-1", organizationId: ACADEMY_ORG, name: "Seminário de Guarda", status: "active", instructors: [] }];
  s.eventSessions = [
    ...(s.eventSessions ?? []),
    { id: "evs-1", eventId: "ev-1", date: "2026-09-23", start: "09:00", end: "12:00", status: "scheduled" },
  ];
  s.eventRegistrations = [
    ...(s.eventRegistrations ?? []),
    ...studentIds.map((studentId, i) => ({ id: `reg-${i}`, eventId: "ev-1", studentId, status: "confirmed", scope: "full" })),
  ];
}

describe("automáticos de relacionamento (Sentimos sua falta, Pacote acabando, Evento amanhã)", () => {
  beforeEach(async () => {
    resetAcademy();
    jiu = await createClass({ name: "Jiu-Jitsu Noite", instructorId: (await createInstructor("Carlos")).id, slots: [MON, WED] });
    at("20:00");
  });
  afterEach(() => at("10:00"));

  it("sem o Pro com o WhatsApp oficial, nada sai", async () => {
    const bia = await student("Bia");
    await absentThreeTimes(bia);
    lastLessonPackage(bia.id);
    expect(await runRetentionAutomations()).toEqual({ absence: 0, packages: 0, events: 0 });
    expect(store.messageLogs).toHaveLength(0);
  });

  it("Sentimos sua falta: uma vez por sequência, depois do horário e só com autorização", async () => {
    const bia = await student("Bia");
    const semAutorizacao = await student("Caio", { phone: "11977770001", whatsappConsentStatus: "unknown" });
    await absentThreeTimes(bia);
    await absentThreeTimes(semAutorizacao);
    await connectOfficial();

    at("13:00");
    expect((await runRetentionAutomations()).absence).toBe(0);
    at("14:30");
    expect((await runRetentionAutomations()).absence).toBe(1);
    expect(await runRetentionAutomations()).toMatchObject({ absence: 0 });
    expect(logsOf("absence_alert").map((l) => l.clientId)).toEqual([bia.id]);
    expect(logsOf("absence_alert")[0].automatic).toBe(true);
    expect(logsOf("absence_alert")[0].content).toContain("Sentimos sua falta");
  });

  it("Sentimos sua falta: quem faltou há mais de 7 dias não é chamado", async () => {
    const bia = await student("Bia");
    await absentThreeTimes(bia);
    await connectOfficial();
    // Ultima falta em 21/09; oito dias depois ja nao chama.
    at("20:00", "2026-09-29");
    expect((await runRetentionAutomations()).absence).toBe(0);
    at("20:00", "2026-09-28");
    expect((await runRetentionAutomations()).absence).toBe(1);
  });

  it("aluno menor: a mensagem vai para o responsável", async () => {
    const leo = await student("Leo", {
      phone: "",
      birthDate: "2015-03-01",
      guardians: [{ name: "Ana", relationship: "Mãe", phone: "+5511988880000", financial: true }],
    });
    await absentThreeTimes(leo);
    await connectOfficial();
    expect((await runRetentionAutomations()).absence).toBe(1);
    expect(logsOf("absence_alert")[0]).toMatchObject({ clientId: leo.id, recipientName: "Ana", recipientPhone: "5511988880000" });
  });

  it("Pacote acabando: na última aula, uma vez por pacote", async () => {
    const bia = await student("Bia");
    lastLessonPackage(bia.id);
    await connectOfficial();
    expect((await runRetentionAutomations()).packages).toBe(1);
    expect(logsOf("package_ending")[0].content).toContain("10 aulas");
    at("21:00");
    expect((await runRetentionAutomations()).packages).toBe(0);
    at("12:00", "2026-09-23");
    expect((await runRetentionAutomations()).packages).toBe(0);
  });

  it("Evento amanhã: chega desligado; ligado, avisa cada inscrito uma vez", async () => {
    const bia = await student("Bia");
    const caio = await student("Caio", { phone: "11977770001" });
    eventTomorrow([bia.id, caio.id]);
    await connectOfficial();
    expect((await runRetentionAutomations()).events).toBe(0);

    template("event_reminder").enabled = true;
    at("17:00");
    expect((await runRetentionAutomations()).events).toBe(0);
    at("18:30");
    expect((await runRetentionAutomations()).events).toBe(2);
    expect((await runRetentionAutomations()).events).toBe(0);
    expect(logsOf("event_reminder")[0].content).toContain("Seminário de Guarda");
  });

  it("modelo desligado não envia", async () => {
    const bia = await student("Bia");
    await absentThreeTimes(bia);
    await connectOfficial();
    template("absence_alert").enabled = false;
    expect((await runRetentionAutomations()).absence).toBe(0);
  });

  it("o recorte da rotina carrega tudo o que a regra lê", async () => {
    const bia = await student("Bia");
    await absentThreeTimes(bia);
    lastLessonPackage(bia.id);
    eventTomorrow([bia.id]);
    await connectOfficial();
    template("event_reminder").enabled = true;
    await checkSlice("cron.retentionAutomations", retentionAutomationsSlice, [], async () => runRetentionAutomations());
  });
});
