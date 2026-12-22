import "server-only";
import { isDisposableEmail } from "./disposable-email";
import { sql } from "./db";
import { escapeLike as escapeLikeText, normalizeSearch } from "../list-filters";
import { pageInfo } from "../pagination";
import type { SubscriptionJson } from "../space-plan";

/**
 * Espacos (tenants) para o painel. So leitura do `public` pelas visoes do schema
 * `platform` e pelas colunas liberadas de `organizations`: nenhum dado de aluno.
 */
export const SPACES_PAGE_SIZE = 25;

export const SPACE_SORTS = ["recent", "name", "activity"] as const;
export type SpaceSort = (typeof SPACE_SORTS)[number];
export const SPACE_SITUATIONS = [
  "all",
  "paid",
  "grace",
  "reverted",
  "scheduled",
  "courtesy",
  "inactive",
  "no_access_30d",
  "no_online",
  "errors_24h",
  "suspect",
  "closure_requested",
  "deletion_scheduled",
  "deleted",
] as const;
export type SpaceSituation = (typeof SPACE_SITUATIONS)[number];

export interface SpaceFilters {
  q?: string;
  tier?: "free" | "pro" | "scale";
  situation?: SpaceSituation;
  area?: string;
  createdWithin?: 1 | 7 | 30;
  sort?: SpaceSort;
  page: number;
}

export interface SpaceRow {
  id: string;
  name: string;
  area: string | null;
  customAreaName: string | null;
  model: string;
  status: "active" | "inactive" | "deletion_scheduled" | "deleted";
  subscription: SubscriptionJson | null;
  createdAt: Date;
  ownerName: string | null;
  studentsActive: number;
  classesActive: number;
  usersActive: number;
  lastSignInAt: Date | null;
  gatewayStatus: string | null;
  errors24h: number;
  /** Dono com e-mail temporario (lista do app, 22/12/2026). */
  ownerEmailDisposable: boolean;
  /** Sinais de abuso (22/12/2026): vazio = nada suspeito. */
  suspectReasons: string[];
  /** Bloqueado por abuso pela equipe (nao so inativo). */
  abuseBlocked: boolean;
  /** Exclusao de vez do bloqueado agendada: a partir de quando (null = nao agendada). */
  abusePurgeAfter: Date | null;
}

type DbRow = {
  id: string;
  name: string;
  class_segment: string | null;
  custom_segment_name: string | null;
  model: string;
  status: "active" | "inactive" | "deletion_scheduled" | "deleted";
  subscription: SubscriptionJson | null;
  created_at: Date;
  owner_name: string | null;
  owner_email: string | null;
  students_active: number | null;
  classes_active: number | null;
  users_active: number | null;
  last_sign_in_at: Date | null;
  gateway_status: string | null;
  errors_24h: number;
  terms_pending: boolean;
  denied_burst_24h: boolean;
  abuse_blocked: boolean;
  abuse_purge_after: Date | null;
};

const toSpace = (r: DbRow): SpaceRow => ({
  id: r.id,
  name: r.name,
  area: r.class_segment,
  customAreaName: r.custom_segment_name,
  model: r.model,
  status: r.status,
  subscription: r.subscription,
  createdAt: r.created_at,
  ownerName: r.owner_name,
  studentsActive: r.students_active ?? 0,
  classesActive: r.classes_active ?? 0,
  usersActive: r.users_active ?? 0,
  lastSignInAt: r.last_sign_in_at,
  gatewayStatus: r.gateway_status,
  errors24h: r.errors_24h,
  ownerEmailDisposable: isDisposableEmail(r.owner_email),
  suspectReasons: suspectReasons(r),
  abuseBlocked: r.abuse_blocked,
  abusePurgeAfter: r.abuse_purge_after,
});

/**
 * Por que o espaco parece abuso (22/12/2026): dono com e-mail temporario,
 * Termos nao aceitos uma hora depois do cadastro, ou pedidos recusados em
 * serie nas ultimas 24 h (alerta do app). Bloqueado por abuso ja nao conta.
 */
function suspectReasons(r: DbRow): string[] {
  if (r.abuse_blocked || r.status === "deleted") return [];
  return [
    isDisposableEmail(r.owner_email) ? "e-mail temporário" : null,
    r.terms_pending ? "Termos não aceitos" : null,
    r.denied_burst_24h ? "pedidos recusados em série" : null,
  ].filter((reason): reason is string => Boolean(reason));
}

/** Dominios de e-mail dos donos que estao na lista de e-mail temporario (filtro "Suspeitos"). */
async function disposableOwnerDomains(): Promise<string[]> {
  const rows = await sql()<{ domain: string }[]>`
    select distinct lower(split_part(owner_email, '@', 2)) as domain from platform.space_owners where owner_email like '%@%'`;
  return rows.map((r) => r.domain).filter((domain) => isDisposableEmail(`x@${domain}`));
}


/** Lista filtrada; `limit` maior que a pagina serve a exportacao. */
export async function listSpaces(filters: SpaceFilters, opts: { all?: boolean } = {}): Promise<{ rows: SpaceRow[]; hasNext: boolean; total: number; page: number }> {
  const term = normalizeSearch(filters.q);
  const q = term ? `%${escapeLikeText(term)}%` : null;
  const situation = filters.situation ?? "all";
  const sort = filters.sort ?? "recent";
  const suspectDomains = situation === "suspect" ? await disposableOwnerDomains() : [];

  const run = (page: number) => {
    const limit = opts.all ? 5000 : SPACES_PAGE_SIZE;
    const offset = opts.all ? 0 : (page - 1) * SPACES_PAGE_SIZE;
    return sql()<(DbRow & { total: number })[]>`
    select *, count(*) over()::int as total from (
      select o.id, o.name, o.class_segment, o.custom_segment_name, o.model, o.status, o.subscription, o.created_at,
             w.owner_name, w.owner_email, s.students_active, s.classes_active, s.users_active, a.last_sign_in_at, o.gateway_status,
             o.settings #>> '{onlinePayments,closure,status}' as closure_status,
             (select count(*)::int from public.error_logs e where e.organization_id = o.id and e.level = 'error' and e.last_seen >= now() - interval '24 hours') as errors_24h,
             (w.terms_accepted_at is null and o.created_at < now() - interval '1 hour') as terms_pending,
             exists (select 1 from public.error_logs e where e.organization_id = o.id and e.event = 'security.denied_burst' and e.last_seen >= now() - interval '24 hours') as denied_burst_24h,
             (o.abuse_blocked_at is not null) as abuse_blocked, o.abuse_purge_after
        from public.organizations o
        left join platform.space_owners w on w.organization_id = o.id
        left join platform.space_stats s on s.organization_id = o.id
        left join platform.space_activity a on a.organization_id = o.id
    ) t
    where (${q}::text is null or t.name ilike ${q} or t.id ilike ${q} or t.owner_name ilike ${q}
           or exists (select 1 from platform.space_owners w2 where w2.organization_id = t.id and w2.owner_email ilike ${q}))
      and (${filters.tier ?? null}::text is null or coalesce(t.subscription->>'tier', 'free') = ${filters.tier ?? null})
      and (${filters.area ?? null}::text is null or t.class_segment = ${filters.area ?? null})
      and (${filters.createdWithin ?? null}::int is null or t.created_at >= now() - make_interval(days => ${filters.createdWithin ?? 0}))
      and (
        ${situation} = 'all'
        or (${situation} = 'paid' and coalesce(t.subscription->>'tier', 'free') <> 'free')
        or (${situation} = 'grace' and coalesce(t.subscription->>'tier', 'free') <> 'free'
            and coalesce(t.subscription->>'renewsOn', t.subscription->>'nextDueDate') < to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'))
        or (${situation} = 'reverted' and coalesce(t.subscription->>'tier', 'free') = 'free' and t.subscription ? 'revertedFrom')
        or (${situation} = 'scheduled' and t.subscription ? 'scheduledChange')
        or (${situation} = 'courtesy' and t.subscription ? 'courtesyUntil')
        or (${situation} = 'inactive' and t.status = 'inactive')
        or (${situation} = 'no_access_30d' and (t.last_sign_in_at is null or t.last_sign_in_at < now() - interval '30 days'))
        or (${situation} = 'no_online' and coalesce(t.gateway_status, '') <> 'approved')
        or (${situation} = 'errors_24h' and t.errors_24h > 0)
        or (${situation} = 'suspect' and not t.abuse_blocked and t.status <> 'deleted'
            and (t.terms_pending or t.denied_burst_24h or lower(split_part(coalesce(t.owner_email, ''), '@', 2)) = any(${suspectDomains}::text[])))
        or (${situation} = 'closure_requested' and t.closure_status = 'requested')
        or (${situation} = 'deletion_scheduled' and t.status = 'deletion_scheduled')
        or (${situation} = 'deleted' and t.status = 'deleted')
      )
    order by case when ${sort} = 'name' then t.name end asc,
             case when ${sort} = 'activity' then t.last_sign_in_at end desc nulls last,
             t.created_at desc, t.id
    limit ${limit} offset ${offset}`;
  };
  let page = Math.max(1, filters.page);
  let rows = await run(page);
  let total = rows[0]?.total ?? 0;
  if (!opts.all && rows.length === 0 && page > 1) {
    // Página além do fim: mostra a última que existe.
    const first = await run(1);
    total = first[0]?.total ?? 0;
    page = pageInfo(1, total, SPACES_PAGE_SIZE).totalPages;
    rows = page > 1 ? await run(page) : first;
  }
  return { rows: rows.map(toSpace), hasNext: !opts.all && page * SPACES_PAGE_SIZE < total, total, page };
}

export async function spaceTotals(): Promise<{ total: number; paid: number; inactive: number; noAccess30d: number }> {
  const [row] = await sql()<{ total: number; paid: number; inactive: number; no_access: number }[]>`
    select count(*)::int as total,
           count(*) filter (where coalesce(o.subscription->>'tier', 'free') <> 'free')::int as paid,
           count(*) filter (where o.status = 'inactive')::int as inactive,
           count(*) filter (where a.last_sign_in_at is null or a.last_sign_in_at < now() - interval '30 days')::int as no_access
      from public.organizations o left join platform.space_activity a on a.organization_id = o.id`;
  return { total: row.total, paid: row.paid, inactive: row.inactive, noAccess30d: row.no_access };
}

export interface SpaceDetail extends SpaceRow {
  ownerEmail: string | null;
  /** public.users.id do dono: a conversa da "Mensagem da equipe" fica ligada a ele. */
  ownerUserId: string | null;
  termsAcceptedAt: Date | null;
  termsVersion: string | null;
  segment: string | null;
  settings: Record<string, unknown> | null;
  studentsTotal: number;
  teachersActive: number;
  chargesOpen: number;
  chargesOpenCents: number;
  lastAttendanceAt: Date | null;
  gatewayProvider: string | null;
  gatewayFeesSyncedAt: Date | null;
  /** Exclusao agendada pelo dono (Zona de perigo, doc product/24 §8.3). */
  deletion: { requestedAt: Date | null; purgeAfter: Date | null; requestedByName: string | null; due: boolean } | null;
  /** Bloqueado por abuso pela equipe (migracao 137): exclusao de vez depois de `purgeAfter`. */
  abuse: { blockedAt: Date; purgeAfter: Date | null; due: boolean } | null;
  online: { paidCount: number; paidCents: number; awaitingCount: number; lostCount: number; platformFeeCents: number };
}

export async function getSpace(id: string): Promise<SpaceDetail | null> {
  const [row] = await sql()<
    (DbRow & {
      owner_email: string | null;
      owner_user_id: string | null;
      terms_accepted_at: Date | null;
      terms_version: string | null;
      segment: string | null;
      settings: Record<string, unknown> | null;
      students_total: number | null;
      teachers_active: number | null;
      charges_open: number | null;
      charges_open_cents: string | null;
      last_attendance_at: Date | null;
      gateway_provider: string | null;
      gateway_fees_synced_at: Date | null;
      deletion_requested_at: Date | null;
      deletion_purge_after: Date | null;
      deletion_requested_by: { name?: string } | null;
      abuse_blocked_at: Date | null;
      abuse_purge_after: Date | null;
      paid_count: number | null;
      paid_cents: string | null;
      awaiting_count: number | null;
      lost_count: number | null;
      platform_fee_cents: string | null;
    })[]
  >`
    select o.id, o.name, o.class_segment, o.custom_segment_name, o.model, o.status, o.subscription, o.created_at, o.segment, o.settings,
           o.gateway_provider, o.gateway_status, o.gateway_fees_synced_at,
           o.deletion_requested_at, o.deletion_purge_after, o.deletion_requested_by, o.abuse_blocked_at, o.abuse_purge_after,
           w.owner_name, w.owner_email, w.owner_user_id, w.terms_accepted_at, w.terms_version,
           s.students_active, s.students_total, s.classes_active, s.teachers_active, s.users_active, s.charges_open, s.charges_open_cents, s.last_attendance_at,
           a.last_sign_in_at,
           (select count(*)::int from public.error_logs e where e.organization_id = o.id and e.level = 'error' and e.last_seen >= now() - interval '24 hours') as errors_24h,
           (w.terms_accepted_at is null and o.created_at < now() - interval '1 hour') as terms_pending,
           exists (select 1 from public.error_logs e where e.organization_id = o.id and e.event = 'security.denied_burst' and e.last_seen >= now() - interval '24 hours') as denied_burst_24h,
           (o.abuse_blocked_at is not null) as abuse_blocked,
           p.paid_count, p.paid_cents, p.awaiting_count, p.lost_count, p.platform_fee_cents
      from public.organizations o
      left join platform.space_owners w on w.organization_id = o.id
      left join platform.space_stats s on s.organization_id = o.id
      left join platform.space_activity a on a.organization_id = o.id
      left join platform.space_online_30d p on p.organization_id = o.id
     where o.id = ${id}`;
  if (!row) return null;
  return {
    ...toSpace(row),
    ownerEmail: row.owner_email,
    ownerUserId: row.owner_user_id,
    termsAcceptedAt: row.terms_accepted_at,
    termsVersion: row.terms_version,
    segment: row.segment,
    settings: row.settings,
    studentsTotal: row.students_total ?? 0,
    teachersActive: row.teachers_active ?? 0,
    chargesOpen: row.charges_open ?? 0,
    chargesOpenCents: Number(row.charges_open_cents ?? 0),
    lastAttendanceAt: row.last_attendance_at,
    gatewayProvider: row.gateway_provider,
    gatewayFeesSyncedAt: row.gateway_fees_synced_at,
    deletion:
      row.status === "deletion_scheduled"
        ? {
            requestedAt: row.deletion_requested_at,
            purgeAfter: row.deletion_purge_after,
            requestedByName: row.deletion_requested_by?.name ?? null,
            // Os 30 dias passaram: "Excluir de vez" aparece em Dados e LGPD.
            due: Boolean(row.deletion_purge_after && row.deletion_purge_after.getTime() <= Date.now()),
          }
        : null,
    abuse: row.abuse_blocked_at
      ? {
          blockedAt: row.abuse_blocked_at,
          purgeAfter: row.abuse_purge_after,
          due: Boolean(row.abuse_purge_after && row.abuse_purge_after.getTime() <= Date.now()),
        }
      : null,
    online: {
      paidCount: row.paid_count ?? 0,
      paidCents: Number(row.paid_cents ?? 0),
      awaitingCount: row.awaiting_count ?? 0,
      lostCount: row.lost_count ?? 0,
      platformFeeCents: Number(row.platform_fee_cents ?? 0),
    },
  };
}

export interface PlanEventRow {
  id: string;
  kind: string;
  tierBefore: string | null;
  tierAfter: string | null;
  intervalBefore: string | null;
  intervalAfter: string | null;
  amountCents: number | null;
  effectiveOn: string | null;
  source: string | null;
  actorName: string | null;
  createdAt: Date;
}

export async function listPlanEvents(organizationId: string, limit = 50): Promise<PlanEventRow[]> {
  const rows = await sql()<
    { id: string; kind: string; tier_before: string | null; tier_after: string | null; interval_before: string | null; interval_after: string | null; amount_cents: number | null; effective_on: string | null; source: string | null; actor: { name?: string } | null; created_at: Date }[]
  >`select id, kind, tier_before, tier_after, interval_before, interval_after, amount_cents, effective_on::text, source, actor, created_at
      from public.subscription_events where organization_id = ${organizationId} order by created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    tierBefore: r.tier_before,
    tierAfter: r.tier_after,
    intervalBefore: r.interval_before,
    intervalAfter: r.interval_after,
    amountCents: r.amount_cents,
    effectiveOn: r.effective_on,
    source: r.source,
    actorName: r.actor?.name ?? null,
    createdAt: r.created_at,
  }));
}

export interface PlatformInvoiceRow {
  id: string;
  kind: string;
  status: string;
  amountCents: number;
  serviceDescription: string;
  invoiceNumber: string | null;
  statusDescription: string | null;
  pdfUrl: string | null;
  attempts: number;
  createdAt: Date;
}

/** Notas fiscais do plano do espaco (doc technical/24 §7.1). */
export async function listPlatformInvoices(organizationId: string, limit = 30): Promise<PlatformInvoiceRow[]> {
  const rows = await sql()<
    { id: string; kind: string; status: string; amount_cents: number; service_description: string; invoice_number: string | null; status_description: string | null; pdf_url: string | null; attempts: number; created_at: Date }[]
  >`select id, kind, status, amount_cents, service_description, invoice_number, status_description, pdf_url, attempts, created_at
      from public.platform_invoices where organization_id = ${organizationId} order by created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    amountCents: r.amount_cents,
    serviceDescription: r.service_description,
    invoiceNumber: r.invoice_number,
    statusDescription: r.status_description,
    pdfUrl: r.pdf_url,
    attempts: r.attempts,
    createdAt: r.created_at,
  }));
}

export interface SpaceNote {
  id: string;
  adminName: string | null;
  body: string;
  pinned: boolean;
  createdAt: Date;
}

export async function listSpaceNotes(organizationId: string): Promise<SpaceNote[]> {
  const rows = await sql()<{ id: string; admin_name: string | null; body: string; pinned: boolean; created_at: Date }[]>`
    select id, admin_name, body, pinned, created_at from platform.space_notes where organization_id = ${organizationId} order by pinned desc, created_at desc`;
  return rows.map((r) => ({ id: r.id, adminName: r.admin_name, body: r.body, pinned: r.pinned, createdAt: r.created_at }));
}

export async function addSpaceNote(input: { organizationId: string; adminId: string; adminName: string; body: string }): Promise<void> {
  await sql()`insert into platform.space_notes (organization_id, admin_id, admin_name, body) values (${input.organizationId}, ${input.adminId}, ${input.adminName}, ${input.body})`;
}

export async function setSpaceNotePinned(id: string, pinned: boolean): Promise<void> {
  await sql()`update platform.space_notes set pinned = ${pinned} where id = ${id}`;
}

export async function deleteSpaceNote(id: string): Promise<{ organizationId: string } | null> {
  const [row] = await sql()<{ organization_id: string }[]>`delete from platform.space_notes where id = ${id} returning organization_id`;
  return row ? { organizationId: row.organization_id } : null;
}
