/**
 * Lista de e-mails por dia (22/12/2026): títulos "Hoje", "Ontem" e "18/12", e a
 * hora exata ("14:32"), tudo no horário de Brasília. Sem banco, para testar.
 */
const ZONE = "America/Sao_Paulo";

/** Dia de Brasília, "2026-12-22". */
export function brasiliaDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Título do dia: "Hoje", "Ontem", "18/12" (ano só quando é outro). */
export function dayHeading(day: string, now: Date = new Date()): string {
  const today = brasiliaDay(now);
  const yesterday = brasiliaDay(new Date(now.getTime() - 86_400_000));
  if (day === today) return "Hoje";
  if (day === yesterday) return "Ontem";
  const [year, month, date] = day.split("-");
  return year === today.slice(0, 4) ? `${date}/${month}` : `${date}/${month}/${year}`;
}

/** Hora de Brasília, "14:32". */
export function brasiliaTime(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" }).format(date);
}

/** Data e hora completas, "22/12/2026 14:32:05". */
export function brasiliaDateTime(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, dateStyle: "short", timeStyle: "medium" }).format(date);
}

/** Agrupa na ordem em que vieram (a lista já vem da mais nova para a mais antiga). */
export function groupByDay<T extends { created_at: Date }>(rows: T[]): Array<{ day: string; rows: T[] }> {
  const groups: Array<{ day: string; rows: T[] }> = [];
  for (const row of rows) {
    const day = brasiliaDay(new Date(row.created_at));
    const last = groups[groups.length - 1];
    if (last?.day === day) last.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}

/** Nome do espaço para a tela: espaço sem nome vira "Espaço sem nome (ced192d0)". */
export function spaceLabel(name: string | null | undefined, id: string): string {
  return name?.trim() || `Espaço sem nome (${id.slice(0, 8)})`;
}
