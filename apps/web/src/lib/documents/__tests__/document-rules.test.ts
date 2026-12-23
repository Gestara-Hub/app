import { describe, expect, it } from "vitest";
import type { GeneratedReportData } from "@gestarahub/contracts";
import { kpiTone, visibleColumns } from "../format";
import { reportToDocument } from "../report-documents";

// Regras dos relatorios de 23/12/2026: coluna vazia some, zero sem cor e
// lista de presenca em branco quando ninguem foi marcado.

const header = {
  organizationName: "Academia Exemplo",
  organizationSegment: "Lutas",
  unitName: "",
  generatedAt: "2026-12-23T10:30:00.000Z",
  generatedBy: "Dono do espaço",
  periodLabel: "Aula de 21/12/2026",
};

function attendance(statuses: Array<"present" | "absent" | "justified" | "unmarked">, belts: Array<string | undefined>): GeneratedReportData {
  const count = (status: string) => statuses.filter((s) => s === status).length;
  return {
    type: "attendance_sheet",
    data: {
      header, classGroupId: "c1", sessionId: "a1", classOptions: [], sessionOptions: [], className: "Judô Adulto",
      modalityName: "Judô", teacherName: "Prof. Aron", sessionDate: "2026-12-21", sessionTime: "08:00",
      totalPresent: count("present"), totalAbsent: count("absent"), totalJustified: count("justified"), totalUnmarked: count("unmarked"),
      occupancyRatePercent: 0,
      rows: statuses.map((status, i) => ({ studentId: `s${i}`, studentName: `Aluno ${i + 1}`, belt: belts[i], status })),
    },
  };
}

describe("colunas que somem", () => {
  const columns = [
    { key: "name", label: "Aluno" },
    { key: "level", label: "Faixa", hideWhenEmpty: true },
    { key: "signature", label: "Assinatura" },
  ];

  it("some só a marcada, quando nenhuma linha tem valor", () => {
    const keys = visibleColumns({ columns, rows: [{ cells: { name: "Ana", level: "" } }, { cells: { name: "Bia" } }] }).map((c) => c.key);
    expect(keys).toEqual(["name", "signature"]);
  });

  it("fica quando uma linha tem valor", () => {
    expect(visibleColumns({ columns, rows: [{ cells: { name: "Ana" } }, { cells: { name: "Bia", level: "Azul" } }] })).toHaveLength(3);
  });

  it("a lista de presença sem trilha perde a coluna Faixa (o traço do serviço conta como vazio)", () => {
    const model = reportToDocument(attendance(["present", "absent"], ["—", undefined]), "2026-12", { levelLabel: "Faixa" });
    const table = model.blocks.find((b) => b.type === "table");
    expect(table && table.type === "table" && visibleColumns(table).map((c) => c.label)).toEqual(["Aluno", "Presença", "Assinatura"]);
  });
});

describe("zero sem cor", () => {
  it("verde e vermelho viram cinza no zero", () => {
    expect(kpiTone({ value: 0, tone: "positive" })).toBe("muted");
    expect(kpiTone({ value: 0, tone: "negative" })).toBe("muted");
    expect(kpiTone({ value: 2, tone: "positive" })).toBe("positive");
    expect(kpiTone({ value: 0 })).toBe("default");
  });
});

describe("lista de presença em branco", () => {
  it("ninguém marcado: sem indicadores e Presença vazia para marcar à mão", () => {
    const model = reportToDocument(attendance(["unmarked", "unmarked"], ["Azul", undefined]), "2026-12", { levelLabel: "Faixa" });
    expect(model.blocks.some((b) => b.type === "kpis")).toBe(false);
    const table = model.blocks.find((b) => b.type === "table");
    expect(table?.type === "table" && table.rows.map((r) => r.cells.status)).toEqual([" ", " "]);
  });

  it("com alguma marcação: indicadores e situação de cada um", () => {
    const model = reportToDocument(attendance(["present", "unmarked"], [undefined, undefined]), "2026-12", { levelLabel: "Faixa" });
    expect(model.blocks.some((b) => b.type === "kpis")).toBe(true);
    const table = model.blocks.find((b) => b.type === "table");
    expect(table?.type === "table" && table.rows.map((r) => r.cells.status)).toEqual(["Presente", "Sem marcação"]);
  });
});

describe("período do cabeçalho", () => {
  it("relação de alunos diz até quando são os cadastrados", () => {
    const roster: GeneratedReportData = { type: "students_roster", data: { header: { ...header, periodLabel: "Dezembro de 2026" }, totalActive: 0, totalPaused: 0, totalInactive: 0, rows: [] } };
    expect(reportToDocument(roster, "2026-12", { levelLabel: "Faixa" }).meta[0]).toEqual({ label: "Cadastrados até", value: "Dezembro de 2026" });
  });
});
