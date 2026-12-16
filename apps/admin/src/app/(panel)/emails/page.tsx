import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { EMAIL_KIND_LIST, emailKindLabel } from "@gestarahub/core/email-log";
import { EmailRows } from "@/components/emails/email-rows";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListContainer } from "@/components/shared/list";
import { Pager } from "@/components/shared/pager";
import { UrlClearFilters, UrlSearch, UrlSelect } from "@/components/shared/url-filters";
import { AUDIT_PERIODS, AUDIT_PERIOD_LABEL } from "@/lib/audit-filters";
import { EMAIL_STATUSES, EMAIL_STATUS_LABEL, parseEmailFilters } from "@/lib/email-filters";
import { pageInfo, parsePage, rangeLabel } from "@/lib/pagination";
import { requireAdmin } from "@/lib/server/context";
import { listEmails } from "@/lib/server/email-log";

export const metadata: Metadata = { title: "E-mails" };

const CLEARABLE = ["q", "kind", "status", "period"];

/** Registro de envios do app e do painel (15/12/2026, doc technical/34): só leitura. */
export default async function EmailsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("support:view");
  const params = await searchParams;
  const { filters, range } = parseEmailFilters(params, parsePage(params.page));
  const { rows, total, page } = await listEmails({ ...filters, ...range });
  const info = pageInfo(page, total);
  const hasFilters = CLEARABLE.some((key) => params[key]);
  const pageHref = (next: number) => {
    const query = new URLSearchParams();
    for (const key of CLEARABLE) if (params[key]) query.set(key, params[key]);
    if (next > 1) query.set("page", String(next));
    const text = query.toString();
    return text ? `/emails?${text}` : "/emails";
  };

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
      <div className="space-y-2">
        {total > 0 ? <p className="px-1 text-xs text-muted-foreground">{rangeLabel(info, "e-mail", "e-mails")}</p> : null}
        <ListContainer
          emptyState={
            rows.length === 0 ? (
              hasFilters ? (
                <EmptyState icon={Mail} title="Nenhum e-mail com esses filtros" description="Tire um filtro ou limpe a busca." />
              ) : (
                <EmptyState icon={Mail} title="Nenhum e-mail registrado ainda" description="Os envios aparecem aqui a partir de agora." />
              )
            ) : undefined
          }
        >
          <EmailRows rows={rows} showSpace />
        </ListContainer>
      </div>
      <Pager page={page} hasNext={info.hasNext} totalPages={info.totalPages} href={pageHref} />
    </>
  );
}
