import "server-only";
import { sql } from "./db";
import { listSpaces, type SpaceRow } from "./spaces";

/**
 * Tela Segurança (22/12/2026, migração 138): recusas, cadastros e conexões,
 * lidos de `public.security_events`. Sem e-mail inteiro nem endereço IP: a
 * marca do IP só agrupa contas da mesma conexão.
 */
export const SECURITY_PERIODS = ["24h", "7d", "30d"] as const;
export type SecurityPeriod = (typeof SECURITY_PERIODS)[number];
export const SECURITY_PERIOD_LABEL: Record<SecurityPeriod, string> = { "24h": "Últimas 24 horas", "7d": "Últimos 7 dias", "30d": "Últimos 30 dias" };
const HOURS: Record<SecurityPeriod, number> = { "24h": 24, "7d": 168, "30d": 720 };
const DAYS: Record<SecurityPeriod, 1 | 7 | 30> = { "24h": 1, "7d": 7, "30d": 30 };

export const SECURITY_KINDS = ["denied", "upload_refused", "signup_blocked", "rate_limited", "signup", "login"] as const;
export type SecurityKind = (typeof SECURITY_KINDS)[number];
export const SECURITY_KIND_LABEL: Record<SecurityKind, string> = {
  denied: "Pedido recusado",
  upload_refused: "Arquivo recusado",
  signup_blocked: "Cadastro barrado",
  rate_limited: "Limite estourado",
  signup: "Cadastro",
  login: "Entrada",
};

export interface SecurityTotals {
  signups: number;
  denied: number;
  uploadsRefused: number;
  signupsBlocked: number;
  rateLimited: number;
}

export async function securityTotals(period: SecurityPeriod): Promise<SecurityTotals> {
  const [row] = await sql()<{ signups: number; denied: number; uploads: number; blocked: number; limited: number }[]>`
    select count(*) filter (where kind = 'signup')::int as signups,
           count(*) filter (where kind = 'denied')::int as denied,
           count(*) filter (where kind = 'upload_refused')::int as uploads,
           count(*) filter (where kind = 'signup_blocked')::int as blocked,
           count(*) filter (where kind = 'rate_limited')::int as limited
      from public.security_events
     where created_at > now() - make_interval(hours => ${HOURS[period]})`;
  return {
    signups: row?.signups ?? 0,
    denied: row?.denied ?? 0,
    uploadsRefused: row?.uploads ?? 0,
    signupsBlocked: row?.blocked ?? 0,
    rateLimited: row?.limited ?? 0,
  };
}

export interface DeniedOffender {
  userId: string | null;
  organizationId: string | null;
  spaceName: string | null;
  ownerName: string | null;
  spaceStatus: string | null;
  abuseBlocked: boolean;
  total: number;
  uploads: number;
  topEvents: string[];
  connections: number;
  lastAt: Date;
}

/** Quem mais foi recusado no período (pessoa e espaço), com as ações mais chamadas. */
export async function topDenied(period: SecurityPeriod, limit = 15): Promise<DeniedOffender[]> {
  const rows = await sql()<
    {
      user_id: string | null;
      organization_id: string | null;
      name: string | null;
      owner_name: string | null;
      status: string | null;
      abuse_blocked: boolean | null;
      total: number;
      uploads: number;
      top_events: string[];
      connections: number;
      last_at: Date;
    }[]
  >`
    with e as (
      select user_id, organization_id, kind, event, ip_mark, created_at
        from public.security_events
       where kind in ('denied', 'upload_refused')
         and created_at > now() - make_interval(hours => ${HOURS[period]})
    ), g as (
      select user_id, organization_id, count(*)::int as total,
             count(*) filter (where kind = 'upload_refused')::int as uploads,
             count(distinct ip_mark)::int as connections, max(created_at) as last_at
        from e group by user_id, organization_id
    )
    select g.*, o.name, w.owner_name, o.status, (o.abuse_blocked_at is not null) as abuse_blocked,
           array(select ev.event from e ev
                  where ev.user_id is not distinct from g.user_id and ev.organization_id is not distinct from g.organization_id
                  group by ev.event order by count(*) desc limit 3) as top_events
      from g
      left join public.organizations o on o.id = g.organization_id
      left join platform.space_owners w on w.organization_id = g.organization_id
     order by g.total desc, g.last_at desc
     limit ${limit}`;
  return rows.map((r) => ({
    userId: r.user_id,
    organizationId: r.organization_id,
    spaceName: r.name,
    ownerName: r.owner_name,
    spaceStatus: r.status,
    abuseBlocked: Boolean(r.abuse_blocked),
    total: r.total,
    uploads: r.uploads,
    topEvents: r.top_events ?? [],
    connections: r.connections,
    lastAt: r.last_at,
  }));
}

export interface RecentSignup extends SpaceRow {
  denied: number;
  uploadsRefused: number;
  ipMark: string | null;
}

/** Espaços criados no período, com recusas e a marca do IP do cadastro. */
export async function recentSignups(period: SecurityPeriod): Promise<RecentSignup[]> {
  const { rows } = await listSpaces({ page: 1, createdWithin: DAYS[period], situation: "all", sort: "recent" }, { all: true });
  const ids = rows.filter((r) => r.createdAt.getTime() > Date.now() - HOURS[period] * 3_600_000).map((r) => r.id);
  if (ids.length === 0) return [];
  const stats = await sql()<{ organization_id: string; denied: number; uploads: number; ip_mark: string | null }[]>`
    select organization_id,
           count(*) filter (where kind = 'denied')::int as denied,
           count(*) filter (where kind = 'upload_refused')::int as uploads,
           (array_agg(ip_mark order by created_at) filter (where kind = 'signup'))[1] as ip_mark
      from public.security_events
     where organization_id = any(${ids}::text[])
     group by organization_id`;
  const byOrg = new Map(stats.map((s) => [s.organization_id, s]));
  return rows
    .filter((r) => ids.includes(r.id))
    .map((r) => ({ ...r, denied: byOrg.get(r.id)?.denied ?? 0, uploadsRefused: byOrg.get(r.id)?.uploads ?? 0, ipMark: byOrg.get(r.id)?.ip_mark ?? null }));
}

export interface SharedConnection {
  ipMark: string;
  spaces: { id: string; name: string; status: string; abuseBlocked: boolean }[];
  events: number;
  lastAt: Date;
}

/** Mesma marca de IP em mais de um espaço no período: contas que podem ser da mesma pessoa. */
export async function sharedConnections(period: SecurityPeriod, limit = 20): Promise<SharedConnection[]> {
  const rows = await sql()<{ ip_mark: string; spaces: { id: string; name: string; status: string; abuse_blocked: boolean }[]; events: number; last_at: Date }[]>`
    select e.ip_mark,
           jsonb_agg(distinct jsonb_build_object('id', o.id, 'name', o.name, 'status', o.status, 'abuse_blocked', o.abuse_blocked_at is not null)) as spaces,
           count(*)::int as events, max(e.created_at) as last_at
      from public.security_events e
      join public.organizations o on o.id = e.organization_id
     where e.ip_mark is not null and e.created_at > now() - make_interval(hours => ${HOURS[period]})
     group by e.ip_mark
    having count(distinct e.organization_id) > 1
     order by count(distinct e.organization_id) desc, max(e.created_at) desc
     limit ${limit}`;
  return rows.map((r) => ({
    ipMark: r.ip_mark,
    spaces: r.spaces.map((s) => ({ id: s.id, name: s.name, status: s.status, abuseBlocked: s.abuse_blocked })),
    events: r.events,
    lastAt: r.last_at,
  }));
}

export interface SecurityEventRow {
  id: string;
  createdAt: Date;
  kind: SecurityKind;
  event: string;
  detail: string | null;
  userId: string | null;
  organizationId: string | null;
  spaceName: string | null;
  ipMark: string | null;
}

export const SECURITY_EVENTS_PAGE_SIZE = 50;

/** Eventos do período, mais novos primeiro; filtra por tipo, espaço (código) ou marca do IP. */
export async function listSecurityEvents(filters: {
  period: SecurityPeriod;
  kind?: SecurityKind;
  spaceId?: string;
  ipMark?: string;
  page: number;
}): Promise<{ rows: SecurityEventRow[]; total: number }> {
  const offset = (Math.max(1, filters.page) - 1) * SECURITY_EVENTS_PAGE_SIZE;
  const rows = await sql()<
    { id: string; created_at: Date; kind: SecurityKind; event: string; detail: string | null; user_id: string | null; organization_id: string | null; name: string | null; ip_mark: string | null; total: number }[]
  >`
    select e.id::text, e.created_at, e.kind, e.event, e.detail, e.user_id, e.organization_id, o.name, e.ip_mark, count(*) over()::int as total
      from public.security_events e
      left join public.organizations o on o.id = e.organization_id
     where e.created_at > now() - make_interval(hours => ${HOURS[filters.period]})
       and (${filters.kind ?? null}::text is null or e.kind = ${filters.kind ?? null})
       and (${filters.spaceId ?? null}::text is null or e.organization_id = ${filters.spaceId ?? null})
       and (${filters.ipMark ?? null}::text is null or e.ip_mark = ${filters.ipMark ?? null})
     order by e.created_at desc, e.id desc
     limit ${SECURITY_EVENTS_PAGE_SIZE} offset ${offset}`;
  return {
    total: rows[0]?.total ?? 0,
    rows: rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      kind: r.kind,
      event: r.event,
      detail: r.detail,
      userId: r.user_id,
      organizationId: r.organization_id,
      spaceName: r.name,
      ipMark: r.ip_mark,
    })),
  };
}

/** Eventos de um espaço (aba Atividade). */
export async function spaceSecurityEvents(organizationId: string, days: number, limit: number): Promise<SecurityEventRow[]> {
  const rows = await sql()<{ id: string; created_at: Date; kind: SecurityKind; event: string; detail: string | null; user_id: string | null; ip_mark: string | null }[]>`
    select id::text, created_at, kind, event, detail, user_id, ip_mark
      from public.security_events
     where organization_id = ${organizationId} and created_at > now() - make_interval(days => ${days})
     order by created_at desc limit ${limit}`;
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, kind: r.kind, event: r.event, detail: r.detail, userId: r.user_id, organizationId, spaceName: null, ipMark: r.ip_mark }));
}
