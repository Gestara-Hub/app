import type { Metadata } from "next";
import Link from "next/link";
import { Ban, FileX, ShieldAlert, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListContainer, ListRow } from "@/components/shared/list";
import { Pager } from "@/components/shared/pager";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { TabLinks } from "@/components/shared/tab-links";
import { UrlClearFilters, UrlSelect } from "@/components/shared/url-filters";
import { Badge } from "@/components/ui/badge";
import { pageInfo, parsePage, rangeLabel } from "@/lib/pagination";
import { can } from "@/lib/permissions";
import { requireAdmin } from "@/lib/server/context";
import {
  SECURITY_EVENTS_PAGE_SIZE,
  SECURITY_KINDS,
  SECURITY_KIND_LABEL,
  SECURITY_PERIODS,
  SECURITY_PERIOD_LABEL,
  listSecurityEvents,
  recentSignups,
  securityTotals,
  sharedConnections,
  topDenied,
  type SecurityKind,
  type SecurityPeriod,
} from "@/lib/server/security";
import { BlockSpaceForAbuseButton } from "../spaces/[id]/plan-forms";

export const metadata: Metadata = { title: "Segurança" };

const TABS = [
  { value: "recusas", label: "Quem mais foi recusado" },
  { value: "cadastros", label: "Cadastros recentes" },
  { value: "conexoes", label: "Mesma conexão" },
  { value: "eventos", label: "Eventos" },
];

const MONO = "break-all font-mono text-xs";
const short = (id: string | null) => (id ? id.slice(0, 8) : "—");

type Params = Record<string, string | undefined>;

export default async function SecurityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { admin } = await requireAdmin("security:view");
  const canBlock = can(admin.role, "lgpd:manage");
  const params = await searchParams;
  const period: SecurityPeriod = SECURITY_PERIODS.includes(params.period as SecurityPeriod) ? (params.period as SecurityPeriod) : "24h";
  const tab = TABS.some((t) => t.value === params.tab) ? (params.tab as string) : "recusas";
  const query = (override: Params) => {
    const usp = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, ...override })) if (value) usp.set(key, value);
    return usp.toString();
  };
  const totals = await securityTotals(period);
  const eventsHref = (kind: SecurityKind) => `/security?${query({ tab: "eventos", kind, page: undefined, space: undefined, ip: undefined })}`;

  return (
    <>
      <PageHeader title="Segurança" description="Recusas, cadastros e conexões. Sem e-mail nem endereço de quem acessa." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <UrlSelect
          param="period"
          ariaLabel="Período"
          allLabel={SECURITY_PERIOD_LABEL["24h"]}
          options={SECURITY_PERIODS.filter((p) => p !== "24h").map((p) => [p, SECURITY_PERIOD_LABEL[p]] as const)}
        />
      </div>
      <StatGrid>
        <Link href={`/security?${query({ tab: "cadastros", page: undefined })}`}>
          <StatCard label="Cadastros novos" value={totals.signups} icon={<UserPlus />} sub={`${totals.signupsBlocked} barrados no cadastro`} />
        </Link>
        <Link href={eventsHref("denied")}>
          <StatCard label="Pedidos recusados" value={totals.denied} icon={<Ban />} tone={totals.denied > 0 ? "warning" : "default"} sub="Sem permissão ou sem os Termos" />
        </Link>
        <Link href={eventsHref("upload_refused")}>
          <StatCard label="Arquivos recusados" value={totals.uploadsRefused} icon={<FileX />} tone={totals.uploadsRefused > 0 ? "warning" : "default"} sub="Tipo ou conteúdo não aceito" />
        </Link>
        <Link href={eventsHref("rate_limited")}>
          <StatCard label="Limites estourados" value={totals.rateLimited} icon={<ShieldAlert />} tone={totals.rateLimited > 0 ? "warning" : "default"} sub="Entrada, código, cadastro, envio" />
        </Link>
      </StatGrid>
      <TabLinks tabs={TABS} active={tab} href={(next) => `/security?${query({ tab: next, page: undefined })}`} />
      {tab === "recusas" ? <Offenders period={period} canBlock={canBlock} /> : null}
      {tab === "cadastros" ? <Signups period={period} canBlock={canBlock} query={query} /> : null}
      {tab === "conexoes" ? <Connections period={period} query={query} /> : null}
      {tab === "eventos" ? <Events params={params} period={period} query={query} /> : null}
    </>
  );
}

function SpaceLink({ id, name }: { id: string | null; name: string | null }) {
  if (!id) return <span className="text-muted-foreground">Sem espaço (antes do login)</span>;
  return (
    <Link href={`/spaces/${id}?tab=atividade`} className="break-words font-medium hover:underline">
      {name ?? short(id)}
    </Link>
  );
}

function BlockedBadge() {
  return (
    <Badge variant="destructive" className="font-normal">
      Bloqueado
    </Badge>
  );
}

async function Offenders({ period, canBlock }: { period: SecurityPeriod; canBlock: boolean }) {
  const rows = await topDenied(period);
  return (
    <ListContainer emptyState={rows.length === 0 ? <EmptyState icon={Ban} title={`Nenhum pedido recusado: ${SECURITY_PERIOD_LABEL[period].toLowerCase()}.`} /> : undefined}>
      {rows.map((row) => (
        <ListRow
          key={`${row.userId}-${row.organizationId}`}
          actions={canBlock && row.organizationId && !row.abuseBlocked && row.spaceStatus !== "deleted" ? <BlockSpaceForAbuseButton spaceId={row.organizationId} /> : undefined}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <SpaceLink id={row.organizationId} name={row.spaceName} />
              {row.abuseBlocked ? <BlockedBadge /> : null}
              <Badge variant="outline" className="border-destructive/40 font-normal text-destructive">
                {row.total} {row.total === 1 ? "recusa" : "recusas"}
              </Badge>
              {row.uploads > 0 ? <Badge variant="outline" className="font-normal">{row.uploads} de arquivo</Badge> : null}
            </div>
            <p className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
              <span>{row.ownerName ?? "Sem dono ativo"}</span>
              <span>pessoa {short(row.userId)}</span>
              <span>
                {row.connections} {row.connections === 1 ? "conexão" : "conexões"}
              </span>
              <span>
                última <RelativeTime date={row.lastAt} />
              </span>
            </p>
            {row.topEvents.length > 0 ? <p className={MONO}>{row.topEvents.join(" · ")}</p> : null}
          </div>
        </ListRow>
      ))}
    </ListContainer>
  );
}

async function Signups({ period, canBlock, query }: { period: SecurityPeriod; canBlock: boolean; query: (o: Params) => string }) {
  const rows = await recentSignups(period);
  return (
    <ListContainer emptyState={rows.length === 0 ? <EmptyState icon={UserPlus} title={`Nenhum espaço novo: ${SECURITY_PERIOD_LABEL[period].toLowerCase()}.`} /> : undefined}>
      {rows.map((row) => (
        <ListRow
          key={row.id}
          actions={canBlock && row.status !== "deleted" && row.status !== "inactive" ? <BlockSpaceForAbuseButton spaceId={row.id} /> : undefined}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <SpaceLink id={row.id} name={row.name} />
              {row.status === "inactive" ? <BlockedBadge /> : null}
              {row.suspectReasons.length > 0 ? (
                <Badge variant="outline" className="border-destructive/40 font-normal text-destructive">
                  Suspeito: {row.suspectReasons.join(", ")}
                </Badge>
              ) : null}
            </div>
            <p className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
              <span>{row.ownerName ?? "Sem dono ativo"}</span>
              <span>
                criado <RelativeTime date={row.createdAt} />
              </span>
              <span>{row.lastSignInAt ? <>acesso <RelativeTime date={row.lastSignInAt} /></> : "nunca entrou"}</span>
              <span>{row.studentsActive} alunos</span>
              <span>{row.denied} recusas</span>
              <span>{row.uploadsRefused} arquivos recusados</span>
              {row.ipMark ? (
                <Link href={`/security?${query({ tab: "eventos", ip: row.ipMark, kind: undefined, space: undefined, page: undefined })}`} className="font-mono underline underline-offset-2">
                  conexão {row.ipMark.slice(0, 6)}
                </Link>
              ) : null}
            </p>
          </div>
        </ListRow>
      ))}
    </ListContainer>
  );
}

async function Connections({ period, query }: { period: SecurityPeriod; query: (o: Params) => string }) {
  const rows = await sharedConnections(period);
  return (
    <div className="space-y-2">
      <p className="px-1 text-xs text-muted-foreground">
        Espaços diferentes usados da mesma conexão (mesma marca do IP). Pode ser a mesma pessoa, ou só a mesma rede, como uma empresa ou a operadora do celular.
      </p>
      <ListContainer emptyState={rows.length === 0 ? <EmptyState title="Nenhuma conexão em mais de um espaço no período." /> : undefined}>
        {rows.map((row) => (
          <ListRow key={row.ipMark}>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link href={`/security?${query({ tab: "eventos", ip: row.ipMark, kind: undefined, space: undefined, page: undefined })}`} className="font-mono text-sm hover:underline">
                  Conexão {row.ipMark.slice(0, 6)}
                </Link>
                <Badge variant="outline" className="font-normal">
                  {row.spaces.length} espaços
                </Badge>
              </div>
              <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm">
                {row.spaces.map((space) => (
                  <span key={space.id} className="inline-flex items-center gap-1">
                    <SpaceLink id={space.id} name={space.name} />
                    {space.abuseBlocked ? <BlockedBadge /> : null}
                  </span>
                ))}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.events} eventos · último <RelativeTime date={row.lastAt} />
              </p>
            </div>
          </ListRow>
        ))}
      </ListContainer>
    </div>
  );
}

async function Events({ params, period, query }: { params: Params; period: SecurityPeriod; query: (o: Params) => string }) {
  const page = parsePage(params.page);
  const kind = SECURITY_KINDS.includes(params.kind as SecurityKind) ? (params.kind as SecurityKind) : undefined;
  const spaceId = params.space || undefined;
  const ipMark = params.ip || undefined;
  const { rows, total } = await listSecurityEvents({ period, kind, spaceId, ipMark, page });
  const info = pageInfo(page, total, SECURITY_EVENTS_PAGE_SIZE);
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <UrlSelect param="kind" ariaLabel="Tipo" allLabel="Todos os tipos" options={SECURITY_KINDS.map((k) => [k, SECURITY_KIND_LABEL[k]] as const)} />
        <UrlClearFilters params={["kind", "space", "ip"]} />
      </div>
      {spaceId || ipMark ? (
        <p className="px-1 text-xs text-muted-foreground">
          {ipMark ? `Só a conexão ${ipMark.slice(0, 6)}. ` : "Só um espaço. "}
          <Link href={`/security?${query({ space: undefined, ip: undefined, page: undefined })}`} className="underline underline-offset-2">
            Ver todos
          </Link>
        </p>
      ) : null}
      <div className="space-y-2">
        <p className="px-1 text-xs text-muted-foreground">{rangeLabel(info, "evento", "eventos")}</p>
        <ListContainer emptyState={rows.length === 0 ? <EmptyState title="Nenhum evento com esses filtros." /> : undefined}>
          {rows.map((row) => (
            <ListRow key={row.id}>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge variant={row.kind === "signup" || row.kind === "login" ? "secondary" : "outline"} className="font-normal">
                    {SECURITY_KIND_LABEL[row.kind]}
                  </Badge>
                  <span className={MONO}>{row.event}</span>
                  {row.detail ? <span className="min-w-0 break-words text-sm">{row.detail}</span> : null}
                </div>
                <p className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
                  <RelativeTime date={row.createdAt} />
                  <SpaceLink id={row.organizationId} name={row.spaceName} />
                  {row.userId ? <span>pessoa {short(row.userId)}</span> : null}
                  {row.ipMark ? (
                    <Link href={`/security?${query({ ip: row.ipMark, page: undefined })}`} className="font-mono underline underline-offset-2">
                      conexão {row.ipMark.slice(0, 6)}
                    </Link>
                  ) : null}
                </p>
              </div>
            </ListRow>
          ))}
        </ListContainer>
        <Pager page={info.page} hasNext={info.page < info.totalPages} totalPages={info.totalPages} href={(p) => `/security?${query({ page: String(p) })}`} />
      </div>
    </div>
  );
}
