import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { ClassMeetingSlot, Weekday } from "@gestarahub/contracts";
import { plural } from "@gestarahub/core/format";

/** Vagas no cabeçalho da turma: lotada só quando enche; acima da capacidade diz quantos a mais (achado 35). */
export function capacityLabel(enrolled: number, capacity: number): string {
  if (enrolled > capacity) return `${enrolled} de ${plural(capacity, "aluno", "alunos")} (acima da capacidade)`;
  if (enrolled === capacity) return "Turma lotada";
  return `${enrolled} de ${plural(capacity, "aluno", "alunos")}`;
}

/** Promover da lista de espera: texto sem gênero fixo para o nome do aluno (achado 34). */
export function promoteWaitlistDescription(studentName: string): string {
  return `A matrícula de ${studentName} será feita na turma, mesmo que ela esteja lotada.`;
}

/** Nome do bloco de aula na grade para leitor de tela: turma, dia, horário e quem dá a aula (achado 38). */
export function sessionLinkLabel(session: {
  className: string;
  date: string;
  start: string;
  end: string;
  instructorName: string;
  isSubstitute?: boolean;
}): string {
  const day = format(parseISO(session.date), "EEEE, d 'de' MMMM", { locale: ptBR });
  const who = session.isSubstitute ? `${session.instructorName} (substituto)` : session.instructorName;
  return `${session.className}, ${day}, das ${session.start} às ${session.end}, com ${who}`;
}

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function weekdaySortKey(day: Weekday): number {
  return day === 0 ? 7 : day;
}

function formatDayRuns(days: Weekday[]): string {
  const uniqueSorted = [...new Set(days)].sort(
    (a, b) => weekdaySortKey(a) - weekdaySortKey(b),
  );
  if (uniqueSorted.length === 0) return "";

  const runs: Weekday[][] = [];
  for (const day of uniqueSorted) {
    const lastRun = runs[runs.length - 1];
    if (
      lastRun &&
      weekdaySortKey(day) === weekdaySortKey(lastRun[lastRun.length - 1]) + 1
    ) {
      lastRun.push(day);
    } else {
      runs.push([day]);
    }
  }

  return runs
    .map((run) => {
      if (run.length >= 3) {
        return `${WEEKDAY_SHORT[run[0]]} a ${WEEKDAY_SHORT[run[run.length - 1]]}`;
      }
      return run.map((d) => WEEKDAY_SHORT[d]).join(", ");
    })
    .join(", ");
}

/**
 * Resume os horarios agrupando dias que compartilham o mesmo horario de inicio
 * (ex.: Seg a Sex · 09:00, ou Seg, Qua, Sex · 08:00).
 */
export function slotsSummary(slots?: ClassMeetingSlot[]): string {
  const list = slots ?? [];
  if (list.length === 0) return "";
  const byStart = new Map<string, Weekday[]>();
  for (const slot of list) {
    const days = byStart.get(slot.start) ?? [];
    days.push(slot.weekday);
    byStart.set(slot.start, days);
  }
  return [...byStart.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, days]) => `${formatDayRuns(days)} · ${start}`)
    .join(" · ");
}
