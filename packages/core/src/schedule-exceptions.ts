import type { DateISO, Id, ScheduleException, ScheduleExceptionScope, TimeISO } from "@gestarahub/contracts";

/**
 * Excecoes de calendario (doc product/32), parte pura: dada uma aula e as
 * excecoes do espaco, qual decide. Os services montam as aulas (horario
 * semanal) e perguntam aqui; nenhum fluxo decide "cancelada" por conta propria.
 */

/** Aula como a regra enxerga: turma, data, inicio e quem da a aula de fato. */
export interface ExceptionSessionRef {
  classGroupId: Id;
  date: DateISO;
  start: TimeISO;
  /** Instrutor efetivo (o substituto, se houver). */
  instructorId: Id;
}

const SPECIFICITY: Record<ScheduleExceptionScope, number> = { space: 1, instructor: 2, class: 3, session: 4 };

/** A excecao alcanca a aula? */
export function exceptionCovers(e: ScheduleException, s: ExceptionSessionRef): boolean {
  if (s.date < e.startDate || s.date > e.endDate) return false;
  switch (e.scope) {
    case "space":
      return true;
    case "instructor":
      return e.instructorId === s.instructorId;
    case "class":
      return e.classGroupId === s.classGroupId;
    case "session":
      return e.classGroupId === s.classGroupId && e.sessionStart === s.start;
    default:
      return false;
  }
}

/**
 * Excecao que decide a aula: a mais especifica vence (aula, turma, quem da a
 * aula, espaco). No empate vence a que tira a aula (duas regras do mesmo
 * alcance discordando: fica sem aula, que e o lado que ninguem descobre na porta).
 */
export function decidingException(
  s: ExceptionSessionRef,
  exceptions: readonly ScheduleException[],
): ScheduleException | undefined {
  let chosen: ScheduleException | undefined;
  for (const e of exceptions) {
    // Aula alterada nao decide se a aula acontece (so como).
    if (e.kind === "changed") continue;
    if (!exceptionCovers(e, s)) continue;
    if (!chosen) {
      chosen = e;
      continue;
    }
    const diff = SPECIFICITY[e.scope] - SPECIFICITY[chosen.scope];
    if (diff > 0 || (diff === 0 && e.kind === "no_class" && chosen.kind !== "no_class")) chosen = e;
  }
  return chosen;
}

/** Excecao que cancela a aula, ou `undefined` quando ela acontece. */
export function cancellationOf(
  s: ExceptionSessionRef,
  exceptions: readonly ScheduleException[],
): ScheduleException | undefined {
  const deciding = decidingException(s, exceptions);
  return deciding?.kind === "no_class" ? deciding : undefined;
}

/**
 * Alteracao da aula naquela data (etapa 2, 19/12/2026): outro horario e/ou
 * outra pessoa. Uma por aula; `start` e o horario original (o id da aula).
 */
export function sessionChangeOf(
  s: Pick<ExceptionSessionRef, "classGroupId" | "date" | "start">,
  exceptions: readonly ScheduleException[],
): ScheduleException | undefined {
  return exceptions.find(
    (e) =>
      e.kind === "changed" &&
      e.scope === "session" &&
      e.classGroupId === s.classGroupId &&
      e.startDate === s.date &&
      e.sessionStart === s.start,
  );
}

/** Excecoes com algum dia dentro do intervalo (para nao varrer o historico inteiro). */
export function exceptionsWithin(
  exceptions: readonly ScheduleException[],
  dateFrom: DateISO,
  dateTo: DateISO,
): ScheduleException[] {
  return exceptions.filter((e) => e.startDate <= dateTo && e.endDate >= dateFrom);
}

// --- Feriados sugeridos ------------------------------------------------------

export interface SuggestedHoliday {
  date: DateISO;
  name: string;
  /**
   * `national`: feriado nacional por lei. `optional`: ponto facultativo que muito
   * espaco fecha. `state`: feriado do estado do espaco (lei estadual).
   */
  kind: "national" | "optional" | "state";
}

function iso(year: number, month: number, day: number): DateISO {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Domingo de Pascoa (calendario gregoriano, algoritmo de Meeus/Jones/Butcher). */
export function easterSunday(year: number): DateISO {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

function shift(date: DateISO, days: number): DateISO {
  const [y, m, d] = date.split("-").map(Number);
  // Meio-dia UTC: somar dias nunca cai em outro dia por horario de verao.
  const t = new Date(Date.UTC(y, m - 1, d, 12));
  t.setUTCDate(t.getUTCDate() + days);
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Feriados do Brasil no ano, em ordem de data: os nacionais (leis 662/1949,
 * 6.802/1980, 10.607/2002 e 14.759/2023) e os pontos facultativos em que muito
 * espaco fecha (Carnaval e Corpus Christi). Com a UF do espaco, tambem os
 * feriados estaduais de data fixa (19/12/2026). Municipais nao entram: sao
 * cadastrados a mao. E so sugestao, nada fecha sozinho.
 */
export function brazilHolidays(year: number, state?: string): SuggestedHoliday[] {
  const easter = easterSunday(year);
  const list: SuggestedHoliday[] = [
    { date: iso(year, 1, 1), name: "Confraternização Universal", kind: "national" },
    { date: shift(easter, -48), name: "Carnaval (segunda)", kind: "optional" },
    { date: shift(easter, -47), name: "Carnaval (terça)", kind: "optional" },
    { date: shift(easter, -2), name: "Sexta-feira Santa", kind: "national" },
    { date: iso(year, 4, 21), name: "Tiradentes", kind: "national" },
    { date: iso(year, 5, 1), name: "Dia do Trabalho", kind: "national" },
    { date: shift(easter, 60), name: "Corpus Christi", kind: "optional" },
    { date: iso(year, 9, 7), name: "Independência do Brasil", kind: "national" },
    { date: iso(year, 10, 12), name: "Nossa Senhora Aparecida", kind: "national" },
    { date: iso(year, 11, 2), name: "Finados", kind: "national" },
    { date: iso(year, 11, 15), name: "Proclamação da República", kind: "national" },
    { date: iso(year, 11, 20), name: "Consciência Negra", kind: "national" },
    { date: iso(year, 12, 25), name: "Natal", kind: "national" },
  ];
  const taken = new Set(list.map((h) => h.date));
  for (const [month, day, name] of STATE_HOLIDAYS[(state ?? "").toUpperCase()] ?? []) {
    const date = iso(year, month, day);
    // Mesmo dia de um nacional (ex.: 21/04 em MG e no DF): fica o nacional.
    if (!taken.has(date)) list.push({ date, name, kind: "state" });
  }
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Feriados estaduais de data fixa por UF (leis estaduais). Os de data movel e os
 * que a lei manda para o domingo ficam de fora; na duvida, o espaco cadastra a mao.
 */
const STATE_HOLIDAYS: Record<string, readonly (readonly [number, number, string])[]> = {
  AC: [[6, 15, "Aniversário do Acre"], [9, 5, "Dia da Amazônia"], [11, 17, "Tratado de Petrópolis"]],
  AL: [[6, 24, "São João"], [6, 29, "São Pedro"], [9, 16, "Emancipação Política de Alagoas"]],
  AM: [[9, 5, "Elevação do Amazonas a província"]],
  AP: [[3, 19, "São José"], [9, 13, "Criação do Território do Amapá"]],
  BA: [[7, 2, "Independência da Bahia"]],
  CE: [[3, 19, "São José"], [3, 25, "Data Magna do Ceará"]],
  DF: [[11, 30, "Dia do Evangélico"]],
  MA: [[7, 28, "Adesão do Maranhão à Independência"]],
  MS: [[10, 11, "Criação do Mato Grosso do Sul"]],
  PA: [[8, 15, "Adesão do Pará à Independência"]],
  PB: [[8, 5, "Fundação da Paraíba"]],
  PE: [[3, 6, "Revolução Pernambucana"]],
  PI: [[10, 19, "Dia do Piauí"]],
  PR: [[12, 19, "Emancipação Política do Paraná"]],
  RJ: [[4, 23, "São Jorge"]],
  RN: [[10, 3, "Mártires de Cunhaú e Uruaçu"]],
  RO: [[1, 4, "Criação de Rondônia"], [6, 18, "Dia do Evangélico"]],
  RR: [[10, 5, "Criação de Roraima"]],
  RS: [[9, 20, "Revolução Farroupilha"]],
  SE: [[7, 8, "Emancipação Política de Sergipe"]],
  SP: [[7, 9, "Revolução Constitucionalista"]],
  TO: [[3, 18, "Autonomia do Tocantins"], [9, 8, "Nossa Senhora da Natividade"], [10, 5, "Criação do Tocantins"]],
};

/** UF do endereco da unidade (texto livre antigo nao tem UF). */
export function addressState(address?: { state?: string } | string | null): string | undefined {
  return typeof address === "object" && address ? address.state?.trim().toUpperCase() || undefined : undefined;
}

/** Feriados sugeridos de `from` ate um ano depois (os do ano corrente que faltam e os do seguinte). */
export function upcomingBrazilHolidays(from: DateISO, state?: string): SuggestedHoliday[] {
  const year = Number(from.slice(0, 4));
  const until = shift(from, 365);
  return [...brazilHolidays(year, state), ...brazilHolidays(year + 1, state)].filter((h) => h.date >= from && h.date <= until);
}
