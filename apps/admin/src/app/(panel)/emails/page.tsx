import type { Metadata } from "next";
import Link from "next/link";
import { Mail, X } from "lucide-react";
import { EMAIL_KIND_LIST, emailKindLabel } from "@gestarahub/core/email-log";
import { EmailRows } from "@/components/emails/email-rows";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Pager } from "@/components/shared/pager";
import { UrlClearFilters, UrlSearch, UrlSelect } from "@/components/shared/url-filters";
import { AUDIT_PERIODS, AUDIT_PERIOD_LABEL } from "@/lib/audit-filters";
import { EMAIL_STATUSES, EMAIL_STATUS_LABEL, parseEmailFilters } from "@/lib/email-filters";
import { pageInfo, parsePage, rangeLabel } from "@/lib/pagination";
import { requireAdmin } from "@/lib/server/context";
import { emailCounts, emailSpaceName, listEmails } from "@/lib/server/email-log";
import { spaceLabel } from "@/lib/email-days";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "E-mails" };

const CLEARABLE = ["q", "kind", "status", "period", "space"];

/** Registro de envios do app e do painel (15/12/2026, doc technical/34): só leitura. */
export default async function EmailsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("support:view");
  const params = await searchParams;
  const { filters, range } = parseEmailFilters(params, parsePage(params.page));
  const [{ rows, total, page }, counts, spaceName] = await Promise.all([
    listEmails({ ...filters, ...range }),
    emailCounts({ q: filters.q, space: filters.space, ...range }),
    filters.space ? emailSpaceName(filters.space) : Promise.resolve(null),
  ]);
  const info = pageInfo(page, total);
  const hasFilters = CLEARABLE.some((key) => params[key]);
  /** Endereco com os filtros de agora, trocando alguns (sem a pagina). */
  const withParams = (changes: Record<string, string | undefined>, next = 1) => {
    const query = new URLSearchParams();
    for (const key of CLEARABLE) if (params[key]) query.set(key, params[key]);
    for (const [key, value] of Object.entries(changes)) {
      if (value) query.set(key, value);
      else query.delete(key);
    }
    if (next > 1) query.set("page", String(next));
    const text = query.toString();
    return text ? `/emails?${text}` : "/emails";
  };
  const pageHref = (next: number) => withParams({}, next);

  return (
    <>
      <PageHeader title="E-mails" description="O que o sistema enviou nos últimos 180 dias. Enviado quer dizer aceito pelo servidor de e-mail, não lido." />
      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
        <UrlSearch placeholder="Buscar e-mail, assunto ou espaço" ariaLabel="Buscar e-mails enviados" />
        <div className="flex flex-wrap items-center gap-2">
          <UrlSelect param="kind" ariaLabel="Tipo" allLabel="Todos os tipos" className="sm:w-64" options={EMAIL_KIND_LIST.map((kind) => [kind, emailKindLabel(kind)] as const)} />
          <UrlSelect param="status" ariaLabel="Resultado" allLabel="Todos os resultados" options={EMAIL_STATUSES.map((status) => [status, EMAIL_STATUS_LABEL[status]] as const)} />
          <UrlSelect param="period" ariaLabel="Período" allLabel="Qualquer data" options={AUDIT_PERIODS.map((item) => [item, AUDIT_PERIOD_LABEL[item]] as const)} />
          <UrlClearFilters params={CLEARABLE} />
        </div>
      </div>
      {/* Atalhos (22/12/2026): so problemas, quantos de cada tipo no periodo e o espaco filtrado. */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {filters.space ? (
          <Chip href={withParams({ space: undefined })} active>
            Espaço: {spaceLabel(spaceName, filters.space)}
            <X className="size-3.5" aria-hidden />
            <span className="sr-only">Tirar o filtro do espaço</span>
          </Chip>
        ) : null}
        <Chip href={withParams({ status: filters.status === "failed" ? undefined : "failed" })} active={filters.status === "failed"} tone={counts.failed > 0 ? "danger" : undefined}>
          Só problemas · {counts.failed}
        </Chip>
        {counts.byKind.map((item) => (
          <Chip key={item.kind} href={withParams({ kind: filters.kind === item.kind ? undefined : item.kind })} active={filters.kind === item.kind}>
            {emailKindLabel(item.kind)} · {item.count}
          </Chip>
        ))}
      </div>
      <div className="space-y-2">
        {total > 0 ? <p className="px-1 text-xs text-muted-foreground">{rangeLabel(info, "e-mail", "e-mails")}</p> : null}
        <EmailRows
          rows={rows}
          showSpace
          emptyState={
            hasFilters ? (
              <EmptyState icon={Mail} title="Nenhum e-mail com esses filtros" description="Tire um filtro ou limpe a busca." />
            ) : (
              <EmptyState icon={Mail} title="Nenhum e-mail registrado ainda" description="Os envios aparecem aqui a partir de agora." />
            )
          }
        />
      </div>
      <Pager page={page} hasNext={info.hasNext} totalPages={info.totalPages} href={pageHref} />
    </>
  );
}

/** Atalho de filtro em forma de etiqueta: clicar liga, clicar de novo desliga. */
function Chip({ href, active = false, tone, children }: { href: string; active?: boolean; tone?: "danger"; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-muted",
        active ? "border-foreground/40 bg-muted font-medium text-foreground" : "text-muted-foreground",
        tone === "danger" && !active && "border-destructive/40 text-destructive",
      )}
    >
      {children}
    </Link>
  );
}
