import { EMAIL_KIND_LIST, type EmailKind } from "@gestarahub/core/email-log";
import { AUDIT_PERIODS, auditRange, type AuditPeriod } from "./audit-filters";
import { normalizeSearch, pickOne } from "./list-filters";

export const EMAIL_STATUSES = ["sent", "failed"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];
export const EMAIL_STATUS_LABEL: Record<EmailStatus, string> = { sent: "Enviado", failed: "Falhou" };

export interface EmailLogRow {
  id: string;
  kind: string;
  to_email: string;
  subject: string;
  status: "sent" | "failed";
  error: string | null;
  organization_id: string | null;
  organization_name: string | null;
  created_at: Date;
  /** Id do envio no servidor de e-mail (SES). */
  ses_message_id: string | null;
  /** Quem enviou: o app ou o painel. */
  source: "app" | "admin";
  /** Destinatário com e-mail temporário (mesma lista do cadastro). */
  disposable: boolean;
}

export const EMAIL_SOURCE_LABEL: Record<EmailLogRow["source"], string> = { app: "App dos clientes", admin: "Painel" };

export interface EmailFilters {
  q?: string;
  kind?: EmailKind;
  status?: EmailStatus;
  /** Só o que foi para este espaço (22/12/2026). */
  space?: string;
  page: number;
}

/** O que a tela "E-mails" aceita do endereço, já validado. `range` são dias de Brasília. */
export function parseEmailFilters(params: Record<string, string | undefined>, page: number, now: Date = new Date()) {
  const period: AuditPeriod | undefined = pickOne(params.period, AUDIT_PERIODS);
  const filters: EmailFilters = {
    q: normalizeSearch(params.q),
    kind: pickOne(params.kind, EMAIL_KIND_LIST),
    status: pickOne(params.status, EMAIL_STATUSES),
    space: params.space && /^[A-Za-z0-9_-]{1,64}$/.test(params.space) ? params.space : undefined,
    page,
  };
  return { filters, range: auditRange({ period }, now) };
}
