import "server-only";
import { EMAIL_KIND_LIST, INTERNAL_EMAIL_KINDS, emailLogEntry, type EmailKind } from "@gestarahub/core/email-log";
import type { SendSesEmailResult } from "@gestarahub/core/ses";
import type { EmailFilters, EmailLogRow } from "../email-filters";
import { likePattern } from "../list-filters";
import { LIST_PAGE_SIZE, pageInfo } from "../pagination";
import { sql } from "./db";
import { isDisposableEmail } from "./disposable-email";

/**
 * Registro de envios (`public.email_log`, doc technical/34). O painel le a
 * tabela e grava so os proprios envios, pela funcao `platform.record_email`.
 */

/** Anota um envio do painel. Nunca lanca: o e-mail ja saiu (ou ja falhou). */
export async function recordEmail(
  input: { kind: EmailKind; toEmail: string; subject: string; organizationId?: string | null },
  result: SendSesEmailResult,
): Promise<void> {
  try {
    const entry = emailLogEntry(input, result);
    await sql()`
      select platform.record_email(${entry.organizationId}, ${entry.kind}, ${entry.toEmail}, ${entry.subject},
                                   ${entry.status}, ${entry.error}, ${entry.sesMessageId})`;
  } catch (error) {
    console.error("[email-log] envio não registrado:", error);
  }
}

type EmailQuery = EmailFilters & { from?: string; to?: string };

export async function listEmails(query: EmailQuery): Promise<{ rows: EmailLogRow[]; total: number; page: number }> {
  const like = likePattern(query.q);
  const kind = query.kind ?? null;
  const status = query.status ?? null;
  const space = query.space ?? null;
  const from = query.from ?? null;
  const to = query.to ?? null;
  // Aba do espaco: so o que foi para o espaco, sem os avisos a equipe.
  const kinds = space ? EMAIL_KIND_LIST.filter((item) => !INTERNAL_EMAIL_KINDS.includes(item)) : null;

  const run = (page: number) =>
    sql()<(Omit<EmailLogRow, "disposable"> & { total: number })[]>`
      select l.id, l.kind, l.to_email, l.subject, l.status, l.error, l.organization_id, o.name as organization_name, l.created_at,
             l.ses_message_id, l.source,
             count(*) over()::int as total
      from public.email_log l
      left join public.organizations o on o.id = l.organization_id
      where (${space}::text is null or l.id in (select s.id from platform.space_email_ids(${space}::text) s))
        and (${kinds}::text[] is null or l.kind = any(${kinds}::text[]))
        and (${kind}::text is null or l.kind = ${kind}::text)
        and (${status}::text is null or l.status = ${status}::text)
        and (${like}::text is null or l.to_email ilike ${like}::text or l.subject ilike ${like}::text or o.name ilike ${like}::text)
        and (${from}::text is null or l.created_at >= (${from}::date)::timestamp at time zone 'America/Sao_Paulo')
        and (${to}::text is null or l.created_at < ((${to}::date) + 1)::timestamp at time zone 'America/Sao_Paulo')
      order by l.created_at desc, l.id
      limit ${LIST_PAGE_SIZE} offset ${(page - 1) * LIST_PAGE_SIZE}`;

  let page = Math.max(1, query.page);
  let rows = await run(page);
  let total = rows[0]?.total ?? 0;
  if (rows.length === 0 && page > 1) {
    // Página além do fim: mostra a última que existe.
    const first = await run(1);
    total = first[0]?.total ?? 0;
    page = pageInfo(1, total).totalPages;
    rows = page > 1 ? await run(page) : first;
  }
  return { rows: rows.map((row) => ({ ...row, disposable: isDisposableEmail(row.to_email) })), total, page };
}

/**
 * Quantos por tipo e quantos falharam (22/12/2026), com os mesmos filtros da
 * lista menos o tipo e o resultado: um pico de códigos ou de trocas de e-mail
 * salta aos olhos.
 */
export async function emailCounts(query: Omit<EmailQuery, "page">): Promise<{ byKind: Array<{ kind: string; count: number }>; failed: number }> {
  const like = likePattern(query.q);
  const space = query.space ?? null;
  const from = query.from ?? null;
  const to = query.to ?? null;
  const kinds = space ? EMAIL_KIND_LIST.filter((item) => !INTERNAL_EMAIL_KINDS.includes(item)) : null;
  const rows = await sql()<{ kind: string; count: number; failed: number }[]>`
    select l.kind, count(*)::int as count, count(*) filter (where l.status = 'failed')::int as failed
    from public.email_log l
    left join public.organizations o on o.id = l.organization_id
    where (${space}::text is null or l.id in (select s.id from platform.space_email_ids(${space}::text) s))
      and (${kinds}::text[] is null or l.kind = any(${kinds}::text[]))
      and (${like}::text is null or l.to_email ilike ${like}::text or l.subject ilike ${like}::text or o.name ilike ${like}::text)
      and (${from}::text is null or l.created_at >= (${from}::date)::timestamp at time zone 'America/Sao_Paulo')
      and (${to}::text is null or l.created_at < ((${to}::date) + 1)::timestamp at time zone 'America/Sao_Paulo')
    group by l.kind
    order by count(*) desc, l.kind`;
  return { byKind: rows.map(({ kind, count }) => ({ kind, count })), failed: rows.reduce((sum, row) => sum + row.failed, 0) };
}

/** Nome do espaço do filtro (para o chip "Espaço: ..."). */
export async function emailSpaceName(spaceId: string): Promise<string | null> {
  const [row] = await sql()<{ name: string | null }[]>`select name from public.organizations where id = ${spaceId}`;
  return row ? (row.name ?? "") : null;
}
