import "server-only";
import { sql } from "./db";
import { listUserOccurrences } from "./health";
import { actionTitle, buildTimeline, type TimelineItem } from "../user-timeline";

/**
 * A linha do tempo de uma pessoa (doc technical/21): erros, ações auditadas e
 * conversas, numa janela em volta de um instante ou nos últimos dias. As ações
 * vêm da visão `platform.user_activity` (só tipo e hora, sem nome de aluno).
 */
export interface TimelineInput {
  userId: string;
  /** Espaço da pessoa; sem ele não há como buscar as ações auditadas. */
  organizationId: string | null;
  around?: Date;
  windowMinutes?: number;
  days?: number;
  limit?: number;
}

export async function userTimeline(input: TimelineInput): Promise<TimelineItem[]> {
  const limit = input.limit ?? 50;
  const window = input.windowMinutes ?? 30;
  const days = input.days ?? 7;
  const around = input.around ?? null;
  // Janela: ±minutos em volta do instante, ou os últimos dias (um dos dois vale).
  const [errors, actions, threads] = await Promise.all([
    listUserOccurrences({ userId: input.userId, around: input.around, windowMinutes: window, days, limit }),
    input.organizationId
      ? sql()<{ occurred_at: Date; action: string; target_type: string | null; failed: boolean; error_reference: string | null }[]>`
          select occurred_at, action, target_type, failed, error_reference
            from platform.user_activity
           where organization_id = ${input.organizationId} and user_id = ${input.userId}
             and (${around}::timestamptz is null
                  or occurred_at between ${around}::timestamptz - make_interval(mins => ${window}) and ${around}::timestamptz + make_interval(mins => ${window}))
             and (${around ? null : days}::int is null or occurred_at > now() - make_interval(days => ${around ? 0 : days}))
           order by occurred_at desc limit ${limit}`
      : Promise.resolve([]),
    sql()<{ id: string; number: number; subject: string; created_at: Date }[]>`
      select id, number, subject, created_at from platform.support_threads
       where user_id = ${input.userId}
         and (${around}::timestamptz is null
              or created_at between ${around}::timestamptz - make_interval(mins => ${window}) and ${around}::timestamptz + make_interval(mins => ${window}))
         and (${around ? null : days}::int is null or created_at > now() - make_interval(days => ${around ? 0 : days}))
       order by created_at desc limit ${limit}`,
  ]);
  return buildTimeline(
    errors.map((hit) => ({
      kind: "error" as const,
      at: hit.occurredAt,
      title: hit.event,
      detail: [hit.message, hit.context.route ? String(hit.context.route) : null, hit.context.release ? `versão ${String(hit.context.release)}` : null].filter(Boolean).join(" · "),
      href: `/health/errors/${hit.errorId}`,
      failed: true,
      reference: hit.reference,
    })),
    actions.map((a) => ({
      kind: "action" as const,
      at: a.occurred_at,
      title: actionTitle(a.action, a.target_type),
      detail: a.failed ? "falhou" : undefined,
      failed: a.failed,
      reference: a.error_reference,
    })),
    threads.map((t) => ({
      kind: "thread" as const,
      at: t.created_at,
      title: t.subject,
      detail: `Abriu a conversa GH-${t.number}`,
      href: `/support/${t.id}`,
    })),
  ).slice(0, limit);
}

/**
 * Linha do tempo do espaço (aba Atividade, 22/12/2026): cadastro e entradas,
 * recusas e arquivos recusados, ações da Auditoria, erros, e-mails e conversas,
 * de todas as pessoas do espaço, numa lista só. Sem nome de aluno nem texto.
 */
export async function spaceTimeline(organizationId: string, days = 7, limit = 200): Promise<TimelineItem[]> {
  const [events, actions, errors, emails, threads] = await Promise.all([
    sql()<{ created_at: Date; kind: string; event: string; detail: string | null; user_id: string | null; ip_mark: string | null }[]>`
      select created_at, kind, event, detail, user_id, ip_mark from public.security_events
       where organization_id = ${organizationId} and created_at > now() - make_interval(days => ${days})
       order by created_at desc limit ${limit}`,
    sql()<{ occurred_at: Date; action: string; target_type: string | null; failed: boolean; error_reference: string | null; user_id: string }[]>`
      select occurred_at, action, target_type, failed, error_reference, user_id from platform.user_activity
       where organization_id = ${organizationId} and occurred_at > now() - make_interval(days => ${days})
       order by occurred_at desc limit ${limit}`,
    sql()<{ id: string; last_seen: Date; event: string; message: string; count: number; last_reference: string | null }[]>`
      select id::text, last_seen, event, message, count, last_reference from public.error_logs
       where organization_id = ${organizationId} and last_seen > now() - make_interval(days => ${days})
       order by last_seen desc limit ${limit}`,
    sql()<{ created_at: Date; kind: string; subject: string; status: string }[]>`
      select created_at, kind, subject, status from public.email_log
       where organization_id = ${organizationId} and created_at > now() - make_interval(days => ${days})
       order by created_at desc limit ${limit}`,
    sql()<{ id: string; number: number; subject: string; created_at: Date }[]>`
      select id, number, subject, created_at from platform.support_threads
       where organization_id = ${organizationId} and created_at > now() - make_interval(days => ${days})
       order by created_at desc limit ${limit}`,
  ]);
  const person = (id: string | null) => (id ? `pessoa ${id.slice(0, 8)}` : null);
  const connection = (mark: string | null) => (mark ? `conexão ${mark.slice(0, 6)}` : null);
  return buildTimeline(
    events.map((e) => {
      const access = e.kind === "signup" || e.kind === "login";
      return {
        kind: access ? ("access" as const) : ("security" as const),
        at: e.created_at,
        title: SECURITY_EVENT_TITLE[e.kind] ? `${SECURITY_EVENT_TITLE[e.kind]} · ${e.event}` : e.event,
        detail: [e.detail, person(e.user_id), connection(e.ip_mark)].filter(Boolean).join(" · ") || undefined,
        failed: !access,
      };
    }),
    actions.map((a) => ({
      kind: "action" as const,
      at: a.occurred_at,
      title: actionTitle(a.action, a.target_type),
      detail: [a.failed ? "falhou" : null, person(a.user_id)].filter(Boolean).join(" · ") || undefined,
      failed: a.failed,
      reference: a.error_reference,
    })),
    errors.map((e) => ({
      kind: "error" as const,
      at: e.last_seen,
      title: e.event,
      detail: `${e.message.slice(0, 200)} · ${e.count} vez${e.count > 1 ? "es" : ""} (a hora é a da última)`,
      href: `/health/errors/${e.id}`,
      failed: true,
      reference: e.last_reference,
    })),
    emails.map((e) => ({
      kind: "email" as const,
      at: e.created_at,
      title: e.subject,
      detail: e.status === "failed" ? "não enviado" : undefined,
      failed: e.status === "failed",
    })),
    threads.map((t) => ({
      kind: "thread" as const,
      at: t.created_at,
      title: t.subject,
      detail: `Abriu a conversa GH-${t.number}`,
      href: `/support/${t.id}`,
    })),
  ).slice(0, limit);
}

const SECURITY_EVENT_TITLE: Record<string, string> = {
  denied: "Pedido recusado",
  upload_refused: "Arquivo recusado",
  signup_blocked: "Cadastro barrado",
  rate_limited: "Limite estourado",
  signup: "Cadastrou",
  login: "Entrou",
};
