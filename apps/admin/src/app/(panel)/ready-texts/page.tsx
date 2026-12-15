import type { Metadata } from "next";
import { MessageSquareText } from "lucide-react";
import { EMAIL_ICON_VERSION, hostedEmailAssetUrl, type EmailIconState } from "@gestarahub/core/email-layouts";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FormDrawer } from "@/components/shared/form-drawer";
import { ListContainer, ListRow } from "@/components/shared/list";
import { Pager } from "@/components/shared/pager";
import { TabLinks } from "@/components/shared/tab-links";
import { UrlClearFilters, UrlSearch } from "@/components/shared/url-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { normalizeSearch } from "@/lib/filter-input";
import { pageInfo, parsePage, rangeLabel } from "@/lib/pagination";
import { requireAdmin } from "@/lib/server/context";
import { getEnv } from "@/lib/server/env";
import { MACRO_PAGE_SIZE, searchMacros } from "@/lib/server/macros";
import { ReadyTextForm, type ReadyTextKind } from "./ready-text-form";
import { ReadyTextRowActions } from "./ready-text-row-actions";

export const metadata: Metadata = { title: "Textos prontos" };

const TABS: { value: ReadyTextKind; label: string }[] = [
  { value: "team_message", label: "Mensagem ao dono" },
  { value: "support_reply", label: "Respostas do suporte" },
];

const KIND_COPY: Record<ReadyTextKind, { add: string; addDescription: string; empty: string; singular: string; plural: string }> = {
  team_message: {
    add: "+ Novo texto",
    addDescription: "Aparece em \"Usar um texto pronto\" na Mensagem ao dono de cada espaço.",
    empty: "Nenhum texto de mensagem ao dono",
    singular: "texto",
    plural: "textos",
  },
  support_reply: {
    add: "+ Nova resposta",
    addDescription: "Aparece em \"Inserir resposta pronta\" em cada conversa do suporte.",
    empty: "Nenhuma resposta pronta",
    singular: "resposta",
    plural: "respostas",
  },
};

/**
 * Textos prontos (15/12/2026): cartas da "Mensagem ao dono" e respostas do
 * suporte. Os padrão (migração 127) só se veem e duplicam; os da equipe se
 * editam e excluem.
 */
export default async function ReadyTextsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  await requireAdmin("support:reply");
  const params = await searchParams;
  const kind: ReadyTextKind = params.tab === "support_reply" ? "support_reply" : "team_message";
  const q = normalizeSearch(params.q);
  const { rows, total, page } = await searchMacros({ q, page: parsePage(params.page), kind });
  const info = pageInfo(page, total, MACRO_PAGE_SIZE);
  const copy = KIND_COPY[kind];
  const hostedIconUrl = hostedEmailAssetUrl(getEnv().WEB_APP_URL, "email-icon.png", EMAIL_ICON_VERSION);
  const icon: EmailIconState = { hostedIconUrl };

  const tabHref = (tab: string) => `/ready-texts?tab=${tab}`;
  const pageHref = (next: number) => {
    const query = new URLSearchParams({ tab: kind });
    if (q) query.set("q", q);
    if (next > 1) query.set("page", String(next));
    return `/ready-texts?${query.toString()}`;
  };
  const addDrawer = (
    <FormDrawer title={copy.add.replace("+ ", "")} description={copy.addDescription} width="sm:max-w-5xl" trigger={<Button>{copy.add}</Button>}>
      <ReadyTextForm kind={kind} icon={icon} />
    </FormDrawer>
  );

  return (
    <>
      <PageHeader title="Textos prontos" description="Textos que a equipe usa para escrever aos clientes. Os padrão não mudam: duplique para adaptar.">
        {addDrawer}
      </PageHeader>
      <TabLinks tabs={TABS} active={kind} href={tabHref} />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <UrlSearch placeholder="Buscar no título, no assunto ou no texto" ariaLabel="Buscar textos prontos" />
        <UrlClearFilters params={["q"]} />
      </div>

      <div className="space-y-2">
        {total > 0 ? <p className="px-1 text-xs text-muted-foreground">{rangeLabel(info, copy.singular, copy.plural)}</p> : null}
        <ListContainer
          emptyState={
            rows.length === 0 ? (
              q ? (
                <EmptyState icon={MessageSquareText} title="Nenhum texto para esta busca" description="Mude o texto da busca ou limpe o filtro." />
              ) : (
                <EmptyState icon={MessageSquareText} title={copy.empty} />
              )
            ) : undefined
          }
        >
          {rows.map((text) => (
            <ListRow key={text.id} actions={<ReadyTextRowActions text={text} icon={icon} />}>
              <p className="flex min-w-0 flex-wrap items-center gap-2 font-medium">
                <span className="min-w-0 break-words">{text.title}</span>
                {text.isDefault ? (
                  <Badge variant="secondary" className="font-normal">
                    Padrão
                  </Badge>
                ) : null}
              </p>
              {text.subject ? <p className="mt-0.5 min-w-0 break-words text-sm">Assunto: {text.subject}</p> : null}
              <p className="mt-1 min-w-0 whitespace-pre-wrap break-words text-sm text-muted-foreground">{text.body}</p>
            </ListRow>
          ))}
        </ListContainer>
      </div>
      <Pager page={page} hasNext={info.hasNext} totalPages={info.totalPages} href={pageHref} />
    </>
  );
}
