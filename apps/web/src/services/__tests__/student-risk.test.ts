import type { ClassGroupView, Client } from "@gestarahub/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { clientsService } from "@/services/clients";
import { turmasService } from "@/services/classes";
import { studentRiskOf, type StudentRiskInput } from "@/services/clients/studentRiskRules";
import { riskReasonsText } from "@/lib/student-risk";
import { checkSlice } from "@/services/world/sliceCheck";
import { clientSlices } from "@/services/clients/clientSlices";
import { createClass, createInstructor, createStudent, resetAcademy, sessionIdOf } from "@/test/academy";

const TODAY = "2026-12-26";
const G = "g1";

function input(over: Partial<StudentRiskInput> = {}): StudentRiskInput {
  return {
    studentId: "a",
    enrollments: [{ classGroupId: G, enrolledOn: "2026-09-01" }],
    marks: [],
    rollCallDays: new Map([[G, ["2026-12-22"]]]),
    overdueDueDates: [],
    packageEnded: false,
    ...over,
  };
}

describe("studentRiskOf (aluno em risco, doc product/35)", () => {
  it("sumiu: sem presença em 21 dias com chamada feita na turma basta sozinho", () => {
    const r = studentRiskOf(input({ marks: [{ classGroupId: G, date: "2026-11-30", status: "present" }] }), TODAY);
    expect(r).toEqual({ studentId: "a", signals: ["missing"], daysAway: 26 });
    expect(riskReasonsText(r!)).toBe("Sumiu há 26 dias");
  });

  it("sem chamada na turma no período, ou matrícula nova, não conta como sumiu", () => {
    expect(studentRiskOf(input({ rollCallDays: new Map() }), TODAY)).toBeNull();
    expect(studentRiskOf(input({ enrollments: [{ classGroupId: G, enrolledOn: "2026-12-20" }] }), TODAY)).toBeNull();
  });

  it("um sinal só (pagamento atrasado) não entra; dois entram", () => {
    const present = [{ classGroupId: G, date: "2026-12-22", status: "present" as const }];
    expect(studentRiskOf(input({ marks: present, overdueDueDates: ["2026-12-10"] }), TODAY)).toBeNull();
    const r = studentRiskOf(input({ marks: present, overdueDueDates: ["2026-12-10"], packageEnded: true }), TODAY);
    expect(r?.signals).toEqual(["overdue", "package_ended"]);
    // Vencida ha 7 dias ou menos ainda nao conta.
    expect(studentRiskOf(input({ marks: present, overdueDueDates: ["2026-12-20"], packageEnded: true }), TODAY)).toBeNull();
  });

  it("frequência caiu e faltas seguidas", () => {
    const before = ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-11-05"].map((date) => ({
      classGroupId: G,
      date,
      status: "present" as const,
    }));
    const recent = [
      { classGroupId: G, date: "2026-12-06", status: "present" as const },
      { classGroupId: G, date: "2026-12-08", status: "absent" as const },
      { classGroupId: G, date: "2026-12-15", status: "absent" as const },
      { classGroupId: G, date: "2026-12-22", status: "absent" as const },
    ];
    const r = studentRiskOf(input({ marks: [...before, ...recent] }), TODAY);
    expect(r?.signals).toEqual(["attendance_drop", "absence_streak"]);
    expect(riskReasonsText(r!)).toBe("Frequência caiu · faltas seguidas");
  });
});

describe("listAtRisk e o filtro Em risco", () => {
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
    enrollment.enrolledAt = "2026-08-01T10:00:00.000Z";
    // Hoje nos testes: 22/09/2026; a turma existe desde 14/09.
    for (const date of ["2026-09-14", "2026-09-21"]) {
      await turmasService.markAttendance({ sessionId: sessionIdOf(jiu.id, date, "19:00"), studentId: bia.id, status: "absent" });
    }
  });

  it("fora do Pro, vazio", async () => {
    store.organization.subscription = { tier: "free" };
    expect(await clientsService.listAtRisk()).toEqual([]);
  });

  it("no Pro, lista e filtra quem está em risco", async () => {
    store.organization.subscription = { tier: "pro" };
    const risks = await clientsService.listAtRisk();
    expect(risks.map((r) => r.studentId)).toEqual([bia.id]);
    expect(risks[0].signals).toContain("missing");
    const page = await clientsService.listPaginated({ risk: true });
    expect(page.items.map((c) => c.id)).toEqual([bia.id]);
    await checkSlice("clients.listAtRisk", clientSlices.listAtRisk, [], () => clientsService.listAtRisk());
    await checkSlice("clients.listPaginated", clientSlices.listPaginated, [{ risk: true }], () => clientsService.listPaginated({ risk: true }));
  });
});
