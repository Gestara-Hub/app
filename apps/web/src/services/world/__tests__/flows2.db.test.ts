import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  Charge,
  ClassGroupView,
  Client,
  TeacherPayout,
  TeacherPayoutView,
  WaitlistEntryView,
} from "@gestarahub/contracts";
import { defaultCertificateTemplate } from "@gestarahub/core/certificate";
import type { ActionResult } from "@/services/server/action";
import { createCategoryAction } from "@/services/catalog/categoriesActions";
import { createProfessionalAction } from "@/services/catalog/teamActions";
import { createPlanAction } from "@/services/billing/catalogActions";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";
import { serviceAction } from "../serviceActions";

let tenant: TestTenant;

beforeEach(async () => {
  tenant = await createTestTenant({
    settings: { defaultDueDay: 10, billingTiming: "prepaid", midMonthStrategy: "full_cycle" },
    subscription: { tier: "pro" },
  });
  // Unidade aberta todos os dias (a turma confere o horario de funcionamento).
  await adminClient()
    .from("units")
    .update({
      business_hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        closed: false,
        start: "06:00",
        end: "22:00",
        shifts: [{ start: "06:00", end: "22:00" }],
      })),
    })
    .eq("id", tenant.unitId)
    .throwOnError();
});

afterEach(async () => {
  await tenant.remove();
});

async function unwrap<T>(pending: Promise<ActionResult<T>>): Promise<T> {
  const result = await pending;
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data;
}

async function call<T>(method: string, ...args: unknown[]): Promise<T> {
  const result = await serviceAction(method, args);
  if (!result.ok) throw new Error(`${method}: ${JSON.stringify(result.error)}`);
  return result.data as T;
}

function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("en-CA");
}

describe("mais fluxos de turmas no servidor (doc 15, fatia 2)", () => {
  it("lista de espera, avulsa, substituição, curso, repasse, certificado, relatório e troca de plano", async () => {
    const admin = adminClient();
    const modality = await unwrap(createCategoryAction({ name: "Judô" }));
    const newTeacher = (name: string) =>
      unwrap(
        createProfessionalAction({ name, status: "active", workingHours: [], serviceIds: [], modalityIds: [modality.id] }),
      );
    const teacher = await newTeacher("Prof Caio");
    const substitute = await newTeacher("Prof Dani");
    const planA = await unwrap(createPlanAction({ name: "Plano A", priceCents: 20000, period: "monthly", status: "active" }));
    const planB = await unwrap(createPlanAction({ name: "Plano B", priceCents: 25000, period: "monthly", status: "active" }));
    const weekday = new Date(`${today()}T12:00:00`).getDay();
    const nextWeek = addDays(today(), 7);

    const group = await call<ClassGroupView>("turmas.create", {
      name: "Judô kids",
      modalityId: modality.id,
      instructorId: teacher.id,
      capacity: 1,
      allowDropin: true,
      sessionPriceCents: 4000,
      planId: planA.id,
      billingMode: "membership",
      meetingSlots: [{ weekday, start: "18:00", end: "19:00" }],
      startDate: "2026-01-05",
      status: "active",
    });
    const newStudent = (name: string, planId?: string) =>
      call<Client>("clients.create", {
        name,
        phone: "11977772222",
        status: "active",
        membershipStatus: "active",
        ...(planId ? { planId, planStartDate: `${today().slice(0, 7)}-01` } : {}),
      });
    const first = await newStudent("Edu", planA.id);
    const second = await newStudent("Fabi");
    await call("turmas.enroll", { classGroupId: group.id, studentId: first.id });

    // Turma cheia: o segundo vai para a lista de espera e depois e promovido.
    const waiting = await call<WaitlistEntryView>("turmas.addToWaitlist", { classGroupId: group.id, studentId: second.id });
    await call("turmas.update", group.id, { capacity: 2 });
    await call("turmas.promoteFromWaitlist", waiting.id);
    const { data: enrolled } = await admin.from("enrollments").select("student_id").eq("class_group_id", group.id);
    expect(enrolled).toHaveLength(2);

    // Aula avulsa na semana que vem gera a cobranca da aula.
    const visitor = await newStudent("Gabi");
    const sessionId = `${group.id}~${nextWeek}~18:00`;
    await call("turmas.reserveSession", { classGroupId: group.id, sessionId, studentId: visitor.id, kind: "dropin" });
    const { data: dropin } = await admin.from("charges").select("kind, amount_cents").eq("student_id", visitor.id);
    expect(dropin).toEqual([{ kind: "dropin", amount_cents: 4000 }]);

    // Substituto na aula: vira "aula alterada" so na pessoa (doc product/32, etapa 2).
    await call("turmas.substituteInstructor", sessionId, { instructorId: substitute.id, reason: "Viagem" });
    // E o horario muda so nesta data: a aula segue com o id da grade.
    await call("turmas.changeSession", sessionId, { start: "19:00", end: "20:00", instructorId: substitute.id, reason: "Viagem" });
    const { data: change } = await admin
      .from("schedule_exceptions")
      .select("kind, scope, session_start, changed_start, changed_end, instructor_id")
      .eq("class_group_id", group.id)
      .eq("kind", "changed")
      .single();
    expect(change).toEqual({
      kind: "changed",
      scope: "session",
      session_start: "18:00",
      changed_start: "19:00",
      changed_end: "20:00",
      instructor_id: substitute.id,
    });

    // Curso parcelado.
    const course = await call<ClassGroupView>("turmas.create", {
      name: "Curso de arbitragem",
      modalityId: modality.id,
      instructorId: teacher.id,
      capacity: 10,
      allowDropin: false,
      billingMode: "course",
      coursePriceCents: 80000,
      courseMaxInstallments: 4,
      meetingSlots: [{ weekday, start: "20:00", end: "21:00" }],
      startDate: today(),
      endDate: addDays(today(), 60),
      status: "active",
    });
    await call("turmas.enroll", {
      classGroupId: course.id,
      studentId: second.id,
      course: { priceCents: 80000, installments: 4, firstDueDate: addDays(today(), 5) },
    });
    const { data: installments } = await admin.from("charges").select("id").eq("student_id", second.id).eq("kind", "course");
    expect(installments).toHaveLength(4);

    // Repasse do professor: regra, previa, fechamento e pagamento.
    const competence = today().slice(0, 7);
    await call("teacherPay.saveRule", teacher.id, {
      components: [{ kind: "per_student", amountCents: 1000 }],
      startCompetence: competence,
    });
    await call("teacherPay.getPayoutPreview", teacher.id, competence);
    const closed = await call<TeacherPayoutView>("teacherPay.closePayout", teacher.id, competence);
    await call<TeacherPayout>("teacherPay.markPayoutPaid", closed.payout!.id, "pix");
    const { data: payout } = await admin.from("teacher_payouts").select("status").eq("id", closed.payout!.id).single();
    expect(payout?.status).toBe("paid");

    // Modelo do certificado vai para a coluna da organizacao.
    const template = { ...defaultCertificateTemplate(), title: "Certificado de judô" };
    delete (template as { updatedAt?: string }).updatedAt;
    await call("certificates.saveTemplate", template);
    const { data: org } = await admin.from("organizations").select("certificate_template").eq("id", tenant.organizationId).single();
    expect((org?.certificate_template as { title: string }).title).toBe("Certificado de judô");
    await call("certificates.resetTemplate");
    const { data: reset } = await admin.from("organizations").select("certificate_template").eq("id", tenant.organizationId).single();
    expect(reset?.certificate_template).toBeNull();

    // Relatorio le o mesmo banco.
    const report = await call<{ rows?: unknown[] }>("reports.generateReport", "students_roster", {});
    expect(report).toBeTruthy();

    // Troca de plano: a mensalidade em aberto do plano antigo e substituida.
    await call("billing.listCharges", { competence });
    // Como a tela: a 1a cobranca do plano novo vai na mesma gravacao que cancela
    // a antiga do mesmo periodo (indice unico da mensalidade).
    const lastDay = new Date(Number(competence.slice(0, 4)), Number(competence.slice(5, 7)), 0).getDate();
    await call("clients.update", first.id, {
      planId: planB.id,
      planStartDate: `${competence}-01`,
      initialCharge: {
        amountCents: 21000,
        dueDate: `${competence}-01`,
        periodStart: `${competence}-01`,
        periodEnd: `${competence}-${String(lastDay).padStart(2, "0")}`,
      },
    });
    const { data: memberships } = await admin
      .from("charges")
      .select("plan_id, status")
      .eq("student_id", first.id)
      .eq("kind", "membership");
    expect(memberships?.filter((c) => c.plan_id === planA.id && c.status !== "canceled")).toEqual([]);
    const after = await call<Charge[]>("billing.listCharges", { competence });
    expect(after.some((c) => c.studentId === first.id && c.planId === planB.id)).toBe(true);
  });

  it("mudar de turma grava a matricula antiga com a turma de destino (doc product/30 §2)", async () => {
    const admin = adminClient();
    const modality = await unwrap(createCategoryAction({ name: "Natação" }));
    const teacher = await unwrap(
      createProfessionalAction({ name: "Prof Rui", status: "active", workingHours: [], serviceIds: [], modalityIds: [modality.id] }),
    );
    const slot = (start: string, end: string) => [{ weekday: 2, start, end }];
    const base = { modalityId: modality.id, instructorId: teacher.id, capacity: 10, startDate: "2026-01-05", status: "active" };
    const a = await call<ClassGroupView>("turmas.create", { ...base, name: "Natação A", meetingSlots: slot("08:00", "09:00") });
    const b = await call<ClassGroupView>("turmas.create", { ...base, name: "Natação B", meetingSlots: slot("10:00", "11:00") });
    const ana = await call<Client>("clients.create", { name: "Ana", phone: "11977772222", status: "active" });
    await call("turmas.enroll", { classGroupId: a.id, studentId: ana.id });

    await call("turmas.moveStudents", { fromClassGroupId: a.id, toClassGroupId: b.id, studentIds: [ana.id] });

    const { data: rows } = await admin
      .from("enrollments")
      .select("class_group_id, status, moved_to_class_group_id, cancellation_reason")
      .eq("student_id", ana.id)
      .order("class_group_id");
    const byClass = new Map((rows ?? []).map((r) => [r.class_group_id, r]));
    expect(byClass.get(a.id)).toMatchObject({ status: "canceled", moved_to_class_group_id: b.id, cancellation_reason: "Mudou para Natação B" });
    expect(byClass.get(b.id)).toMatchObject({ status: "active", moved_to_class_group_id: null });
  });

  it("dias sem aula: cancelar aula, feriado, reativar e remover gravam em schedule_exceptions (doc product/32)", async () => {
    const admin = adminClient();
    const modality = await unwrap(createCategoryAction({ name: "Boxe" }));
    const teacher = await unwrap(
      createProfessionalAction({ name: "Prof Lia", status: "active", workingHours: [], serviceIds: [], modalityIds: [modality.id] }),
    );
    const start = today();
    const weekday = new Date(`${start}T12:00:00`).getDay();
    const group = await call<ClassGroupView>("turmas.create", {
      name: "Boxe A",
      modalityId: modality.id,
      instructorId: teacher.id,
      capacity: 10,
      startDate: start,
      status: "active",
      meetingSlots: [{ weekday, start: "08:00", end: "09:00" }],
    });
    const nextWeek = addDays(start, 7);
    const sessionId = (date: string) => `${group.id}~${date}~08:00`;
    const rows = async () => {
      const { data } = await admin
        .from("schedule_exceptions")
        .select("kind, scope, class_group_id, session_start, start_date, end_date, reason, unit_id")
        .eq("organization_id", tenant.organizationId)
        .order("start_date")
        .order("scope");
      return data ?? [];
    };

    // Cancelar a aula de hoje.
    await call("turmas.createScheduleException", {
      scope: "session",
      classGroupId: group.id,
      sessionStart: "08:00",
      startDate: start,
      endDate: start,
      reason: "Manutenção",
    });
    expect(await rows()).toEqual([
      {
        kind: "no_class",
        scope: "session",
        class_group_id: group.id,
        session_start: "08:00",
        start_date: start,
        end_date: start,
        reason: "Manutenção",
        unit_id: tenant.unitId,
      },
    ]);
    const listed = await call<{ date: string; status: string }[]>("turmas.listSessions", { dateFrom: start, dateTo: nextWeek });
    expect(listed.map((s) => `${s.date} ${s.status}`)).toEqual([`${start} canceled`, `${nextWeek} scheduled`]);

    // Feriado na semana que vem; a turma abre mesmo assim ("Reativar aula").
    const holiday = await call<{ exception: { id: string } }>("turmas.createScheduleException", {
      scope: "space",
      startDate: nextWeek,
      endDate: nextWeek,
      reason: "Feriado",
    });
    await call("turmas.restoreSession", sessionId(nextWeek));
    expect((await rows()).map((r) => `${r.start_date} ${r.scope} ${r.kind}`)).toEqual([
      `${start} session no_class`,
      `${nextWeek} session keep_class`,
      `${nextWeek} space no_class`,
    ]);

    // Reativar a de hoje apaga a linha; remover o feriado leva junto a aula mantida.
    await call("turmas.restoreSession", sessionId(start));
    await call("turmas.removeScheduleException", holiday.exception.id);
    expect(await rows()).toEqual([]);
  });
});
