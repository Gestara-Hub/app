import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ScheduleException } from "@gestarahub/contracts";
import {
  addressState,
  brazilHolidays,
  cancellationOf,
  decidingException,
  easterSunday,
  exceptionsWithin,
  sessionChangeOf,
  upcomingBrazilHolidays,
  type ExceptionSessionRef,
} from "../src/schedule-exceptions.ts";

let seq = 0;
const exception = (over: Partial<ScheduleException>): ScheduleException => ({
  id: `exc-${++seq}`,
  organizationId: "org-1",
  unitId: "unit-1",
  kind: "no_class",
  scope: "space",
  startDate: "2026-12-25",
  endDate: "2026-12-25",
  createdAt: "2026-12-01T12:00:00.000Z",
  updatedAt: "2026-12-01T12:00:00.000Z",
  ...over,
});

const session = (over: Partial<ExceptionSessionRef> = {}): ExceptionSessionRef => ({
  classGroupId: "grp-1",
  date: "2026-12-25",
  start: "19:00",
  instructorId: "prof-a",
  ...over,
});

describe("excecao que decide a aula", () => {
  it("sem excecao, a aula acontece", () => {
    assert.equal(cancellationOf(session(), []), undefined);
  });

  it("feriado do espaco cancela todas as aulas do dia, e so do dia", () => {
    const holiday = exception({});
    assert.equal(cancellationOf(session(), [holiday])?.id, holiday.id);
    assert.equal(cancellationOf(session({ classGroupId: "grp-2", instructorId: "prof-b" }), [holiday])?.id, holiday.id);
    assert.equal(cancellationOf(session({ date: "2026-12-26" }), [holiday]), undefined);
  });

  it("periodo vale do primeiro ao ultimo dia, inclusive", () => {
    const recess = exception({ startDate: "2026-12-21", endDate: "2027-01-03" });
    assert.ok(cancellationOf(session({ date: "2026-12-21" }), [recess]));
    assert.ok(cancellationOf(session({ date: "2027-01-03" }), [recess]));
    assert.equal(cancellationOf(session({ date: "2026-12-20" }), [recess]), undefined);
    assert.equal(cancellationOf(session({ date: "2027-01-04" }), [recess]), undefined);
  });

  it("turma parada so alcanca a propria turma", () => {
    const paused = exception({ scope: "class", classGroupId: "grp-1" });
    assert.ok(cancellationOf(session(), [paused]));
    assert.equal(cancellationOf(session({ classGroupId: "grp-2" }), [paused]), undefined);
  });

  it("ausencia de quem da a aula segue o instrutor de fato: com substituto, a aula acontece", () => {
    const away = exception({ scope: "instructor", instructorId: "prof-a" });
    assert.ok(cancellationOf(session(), [away]));
    assert.equal(cancellationOf(session({ instructorId: "prof-b" }), [away]), undefined);
  });

  it("aula cancelada so alcanca aquele horario daquela turma", () => {
    const one = exception({ scope: "session", classGroupId: "grp-1", sessionStart: "19:00" });
    assert.ok(cancellationOf(session(), [one]));
    assert.equal(cancellationOf(session({ start: "20:00" }), [one]), undefined);
    assert.equal(cancellationOf(session({ classGroupId: "grp-2" }), [one]), undefined);
  });

  it("a mais especifica vence: aula mantida no feriado acontece", () => {
    const holiday = exception({});
    const kept = exception({ kind: "keep_class", scope: "session", classGroupId: "grp-1", sessionStart: "19:00" });
    assert.equal(cancellationOf(session(), [holiday, kept]), undefined);
    assert.equal(decidingException(session(), [kept, holiday])?.id, kept.id);
    // As outras aulas do dia seguem canceladas.
    assert.ok(cancellationOf(session({ start: "20:00" }), [holiday, kept]));
  });

  it("turma mantida no recesso, com uma aula dela cancelada", () => {
    const recess = exception({ startDate: "2026-12-21", endDate: "2026-12-31" });
    const classOn = exception({ kind: "keep_class", scope: "class", classGroupId: "grp-1", startDate: "2026-12-21", endDate: "2026-12-31" });
    const one = exception({ scope: "session", classGroupId: "grp-1", sessionStart: "19:00", startDate: "2026-12-28", endDate: "2026-12-28" });
    const all = [recess, classOn, one];
    assert.equal(cancellationOf(session({ date: "2026-12-23" }), all), undefined);
    assert.equal(cancellationOf(session({ date: "2026-12-28" }), all)?.id, one.id);
    assert.equal(cancellationOf(session({ classGroupId: "grp-2", date: "2026-12-23" }), all)?.id, recess.id);
  });

  it("no empate de alcance, fica sem aula", () => {
    const keep = exception({ kind: "keep_class", scope: "class", classGroupId: "grp-1" });
    const stop = exception({ scope: "class", classGroupId: "grp-1" });
    assert.equal(cancellationOf(session(), [keep, stop])?.id, stop.id);
    assert.equal(cancellationOf(session(), [stop, keep])?.id, stop.id);
  });

  it("exceptionsWithin devolve so as que tocam o intervalo", () => {
    const a = exception({ startDate: "2026-12-01", endDate: "2026-12-05" });
    const b = exception({ startDate: "2026-12-20", endDate: "2027-01-05" });
    assert.deepEqual(exceptionsWithin([a, b], "2026-12-05", "2026-12-10").map((e) => e.id), [a.id]);
    assert.deepEqual(exceptionsWithin([a, b], "2027-01-01", "2027-01-31").map((e) => e.id), [b.id]);
    assert.deepEqual(exceptionsWithin([a, b], "2026-12-06", "2026-12-19"), []);
  });
});

describe("aula alterada (etapa 2, 19/12/2026)", () => {
  const change = {
    id: "chg",
    organizationId: "org",
    unitId: "unit",
    kind: "changed",
    scope: "session",
    classGroupId: "cg",
    sessionStart: "15:00",
    startDate: "2026-09-29",
    endDate: "2026-09-29",
    changedStart: "18:00",
    changedEnd: "19:00",
    createdAt: "",
    updatedAt: "",
  } as ScheduleException;
  const holiday = { ...change, id: "hol", kind: "no_class", scope: "space", changedStart: undefined, changedEnd: undefined } as ScheduleException;
  const ref = { classGroupId: "cg", date: "2026-09-29", start: "15:00", instructorId: "pr" };

  it("não decide se a aula acontece: o feriado continua cancelando", () => {
    assert.equal(cancellationOf(ref, [change]), undefined);
    assert.equal(cancellationOf(ref, [change, holiday])?.id, "hol");
  });

  it("acha a alteração pela turma, data e início da grade", () => {
    assert.equal(sessionChangeOf(ref, [holiday, change])?.id, "chg");
    assert.equal(sessionChangeOf({ ...ref, start: "18:00" }, [change]), undefined);
    assert.equal(sessionChangeOf({ ...ref, date: "2026-10-06" }, [change]), undefined);
  });
});

describe("feriados sugeridos", () => {
  it("Pascoa nos anos conhecidos", () => {
    assert.equal(easterSunday(2024), "2024-03-31");
    assert.equal(easterSunday(2025), "2025-04-20");
    assert.equal(easterSunday(2026), "2026-04-05");
    assert.equal(easterSunday(2027), "2027-03-28");
  });

  it("2026: datas moveis e fixas, em ordem", () => {
    const list = brazilHolidays(2026);
    const dateOf = (name: string) => list.find((h) => h.name === name)?.date;
    assert.equal(dateOf("Carnaval (segunda)"), "2026-02-16");
    assert.equal(dateOf("Carnaval (terça)"), "2026-02-17");
    assert.equal(dateOf("Sexta-feira Santa"), "2026-04-03");
    assert.equal(dateOf("Corpus Christi"), "2026-06-04");
    assert.equal(dateOf("Consciência Negra"), "2026-11-20");
    assert.equal(dateOf("Natal"), "2026-12-25");
    assert.equal(list.length, 13);
    assert.deepEqual([...list].sort((a, b) => a.date.localeCompare(b.date)), list);
    assert.equal(list.filter((h) => h.kind === "optional").length, 3);
  });

  it("proximos 12 meses atravessam a virada do ano", () => {
    const list = upcomingBrazilHolidays("2026-12-10");
    assert.equal(list[0].date, "2026-12-25");
    assert.equal(list[1].date, "2027-01-01");
    assert.ok(list.every((h) => h.date >= "2026-12-10" && h.date <= "2027-12-10"));
    assert.ok(list.some((h) => h.date === "2027-11-20"));
  });

  it("com a UF do espaço entram os feriados estaduais; sem UF, só os nacionais", () => {
    const sp = brazilHolidays(2026, "sp");
    assert.equal(sp.length, 14);
    assert.deepEqual(sp.find((h) => h.kind === "state"), { date: "2026-07-09", name: "Revolução Constitucionalista", kind: "state" });
    assert.equal(brazilHolidays(2026, "XX").length, 13);
    assert.ok(upcomingBrazilHolidays("2026-09-01", "RS").some((h) => h.date === "2026-09-20" && h.kind === "state"));
  });

  it("UF do endereço da unidade", () => {
    assert.equal(addressState({ state: " rj " }), "RJ");
    assert.equal(addressState("Rua sem UF, 10"), undefined);
    assert.equal(addressState(undefined), undefined);
  });
});
