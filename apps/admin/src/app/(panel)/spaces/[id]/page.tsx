import { RelativeDay, RelativeTime } from "@/components/shared/relative-time";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Activity, CreditCard, Landmark, Mail, MessageSquare, ScrollText } from "lucide-react";
import { EmailRows } from "@/components/emails/email-rows";
import { PageHeader } from "@/components/layout/page-header";
import { BackLink } from "@/components/shared/back-link";
import { ConfirmSubmit } from "@/components/shared/confirm-submit";
import { CopyCode } from "@/components/shared/copy-code";
import { EmptyState } from "@/components/shared/empty-state";
import { Fact, FactCard, SectionHeading } from "@/components/shared/fact-list";
import { ListContainer, ListRow, ListSummaryBar } from "@/components/shared/list";
import { Pager } from "@/components/shared/pager";
import { PlanBadge } from "@/components/shared/plan-badge";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { TabLinks } from "@/components/shared/tab-links";
import { ProtocolTag, StatusBadge, UrgentBadge } from "@/components/support/badges";
import { Badge } from "@/components/ui/badge";
import { brl } from "@/lib/format";
import { pageInfo } from "@/lib/pagination";
import { can } from "@/lib/permissions";
import { requireAdmin } from "@/lib/server/context";
import { readSpaceActivation } from "@/lib/server/activation-emails";
import { listEmails } from "@/lib/server/email-log";
import { listErrors, listWebhooks } from "@/lib/server/health";
import { getSpace, listPlanEvents, listPlatformInvoices, listSpaceNotes } from "@/lib/server/spaces";
import { listMacros, listThreads } from "@/lib/server/support";
import { listTeamMessageRecipients } from "@/lib/server/team-message";
import { sql } from "@/lib/server/db";
import { spaceTimeline } from "@/lib/server/activity";
import { TimelineList } from "@/components/health/timeline-list";
import { Card, CardContent } from "@/components/ui/card";
import { brasiliaDay } from "@/lib/sla";
import { AREA_LABEL, MODEL_LABEL, TIER_LABEL, planName, planSituation } from "@/lib/space-plan";
import { CancelGatewayClosureForm, CloseGatewayAccountForm, CourtesyForm, ForceFreeForm, GraceForm, RevokeCourtesyForm } from "./plan-forms";
import { DataTab } from "./data-tab";
import { AccessForm } from "../../support-view/access-form";
import { listGrants } from "@/lib/server/plans";
import { NoteForm } from "./note-form";
import { TeamMessageForm } from "./team-message-form";
import { setSpaceActivationAction } from "./actions";
import { NoteActions } from "./note-actions";

export const metadata: Metadata = { title: "Espaço" };

const GRANT_LABEL = { courtesy: "Cortesia", grace: "Mais dias para pagar", forced_free: "Voltou ao Grátis" } as const;

const TABS = [
  { value: "resumo", label: "Resumo" },
  { value: "assinatura", label: "Assinatura" },
  { value: "atividade", label: "Atividade" },
  { value: "saude", label: "Saúde" },
  { value: "recebimentos", label: "Recebimentos online" },
  { value: "suporte", label: "Suporte e notas" },
  { value: "emails", label: "E-mails" },
  { value: "auditoria", label: "Auditoria do painel" },
  { value: "dados", label: "Dados e LGPD" },
];

const KIND_LABEL: Record<string, string> = {
  activated: "Assinou",
  upgraded: "Subiu de plano",
  downgraded: "Reduziu o plano",
  canceled: "Cancelou",
  change_scheduled: "Troca marcada",
  change_unscheduled: "Troca desmarcada",
  change_applied: "Troca aplicada",
  renewed: "Renovou",
  reverted_to_free: "Voltou ao Grátis",
  removed_at_partner: "Assinatura removida no parceiro",
  reactivated: "Religou o plano",
  courtesy_granted: "Cortesia concedida",
  courtesy_ended: "Cortesia terminou",
  courtesy_revoked: "Cortesia encerrada",
  grace_extended: "Mais dias para pagar",
  forced_free: "Voltou ao Grátis pelo painel",
};

export default async function SpacePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; page?: string; days?: string }> }) {
  const { admin } = await requireAdmin("spaces:view");
  const { id } = await params;
  const search = await searchParams;
  const space = await getSpace(id);
  if (!space) notFound();
  const tab = TABS.some((t) => t.value === search.tab) ? (search.tab as string) : "resumo";
  const page = Math.max(1, Number.parseInt(search.page ?? "1", 10) || 1);
  const today = brasiliaDay(new Date());
  const href = (next: string) => `/spaces/${space.id}?tab=${next}`;

  return (
    <>
      <BackLink href="/spaces" />
      <PageHeader title={space.name} description={`${space.customAreaName || AREA_LABEL[space.area ?? ""] || "Sem área"} · ${MODEL_LABEL[space.model] ?? space.model}`}>
        <PlanBadge subscription={space.subscription} today={today} />
        {space.abuse?.purgeAfter && space.status !== "deleted" ? (
          <Badge variant="destructive">Exclusão agendada · abuso</Badge>
        ) : space.abuse && space.status !== "deleted" ? (
          <Badge variant="destructive">Bloqueado por abuso</Badge>
        ) : space.status === "inactive" ? (
          <Badge variant="destructive">Inativo</Badge>
        ) : null}
        {space.status === "deletion_scheduled" ? <Badge variant="destructive">Exclusão agendada</Badge> : null}
        {space.status === "deleted" ? <Badge variant="outline">Excluído de vez</Badge> : null}
      </PageHeader>
      <div className="-mt-4 mb-5">
        <CopyCode value={space.id} label="Código" />
      </div>
      <TabLinks tabs={TABS} active={tab} href={href} />

      {tab === "resumo" ? <Summary space={space} /> : null}
      {tab === "assinatura" ? <Subscription space={space} today={today} canGrant={can(admin.role, "plans:grant")} /> : null}
      {tab === "atividade" ? <SpaceActivity spaceId={space.id} days={search.days === "30" ? 30 : search.days === "1" ? 1 : 7} href={(d) => `${href("atividade")}&days=${d}`} /> : null}
      {tab === "saude" ? <Health spaceId={space.id} page={page} href={(p) => `${href("saude")}&page=${p}`} /> : null}
      {tab === "recebimentos" ? <Online space={space} canManage={can(admin.role, "lgpd:manage")} /> : null}
      {tab === "suporte" ? (
        <SupportTab space={space} canAnnotate={can(admin.role, "spaces:annotate")} canAccess={can(admin.role, "support:access")} canReply={can(admin.role, "support:reply")} />
      ) : null}
      {tab === "emails" && can(admin.role, "support:view") ? <SpaceEmails spaceId={space.id} canReply={can(admin.role, "support:reply")} page={page} href={(p) => `${href("emails")}&page=${p}`} /> : null}
      {tab === "emails" && !can(admin.role, "support:view") ? <EmptyState title="Seu papel não vê os e-mails enviados" /> : null}
      {tab === "auditoria" && can(admin.role, "audit:view") ? <PanelAudit spaceId={space.id} /> : null}
      {tab === "dados" && can(admin.role, "lgpd:manage") ? <DataTab space={space} /> : null}
      {tab === "dados" && !can(admin.role, "lgpd:manage") ? <EmptyState title="Só o proprietário vê dados e LGPD" /> : null}
      {tab === "auditoria" && !can(admin.role, "audit:view") ? <EmptyState title="Seu papel não vê a auditoria do painel" /> : null}
    </>
  );
}

type Space = NonNullable<Awaited<ReturnType<typeof getSpace>>>;

/** Aba Atividade (22/12/2026): tudo o que aconteceu no espaco, numa linha do tempo. */
async function SpaceActivity({ spaceId, days, href }: { spaceId: string; days: 1 | 7 | 30; href: (days: number) => string }) {
  const items = await spaceTimeline(spaceId, days);
  const options = [
    [1, "24 horas"],
    [7, "7 dias"],
    [30, "30 dias"],
  ] as const;
  return (
    <section className="space-y-3">
      <SectionHeading
        title="Atividade do espaço"
        description="Cadastro, entradas, recusas, ações, erros, e-mails e conversas de todas as pessoas, do mais novo para o mais antigo. Sem nome de aluno."
      />
      <div className="flex flex-wrap gap-2 text-sm">
        {options.map(([value, label]) => (
          <Link
            key={value}
            href={href(value)}
            className={value === days ? "rounded-md border border-primary/40 px-2.5 py-1 text-primary" : "rounded-md border px-2.5 py-1 text-muted-foreground hover:text-foreground"}
          >
            {label}
          </Link>
        ))}
        <Link href={`/security?tab=eventos&space=${spaceId}`} className="px-2.5 py-1 text-muted-foreground underline underline-offset-2">
          Ver na tela Segurança
        </Link>
      </div>
      <Card>
        <CardContent className="p-4 sm:p-5">
          <TimelineList items={items} empty="Nada neste período." />
        </CardContent>
      </Card>
    </section>
  );
}

function Summary({ space }: { space: Space }) {
  const timeZone = (space.settings as { timeZone?: string } | null)?.timeZone;
  return (
    <div className="space-y-4">
      {space.suspectReasons.length > 0 ? (
        <FactCard
          title="Suspeito de abuso"
          description="Sinais de uso indevido. Se for o caso, use Bloquear por abuso em Dados e LGPD."
        >
          <Fact label="Sinais" value={space.suspectReasons.join(", ")} />
        </FactCard>
      ) : null}
      {space.abuse ? (
        <FactCard
          title="Bloqueado por abuso"
          description="Ninguém do espaço entra e o e-mail dessas pessoas não cria outro espaço. Agendar a exclusão, Excluir de vez ou Reativar ficam em Dados e LGPD."
        >
          <Fact label="Bloqueado" value={<RelativeTime date={space.abuse.blockedAt} />} />
          <Fact
            label="Excluir de vez a partir de"
            value={space.abuse.purgeAfter ? <RelativeTime date={space.abuse.purgeAfter} /> : "Exclusão não agendada"}
          />
        </FactCard>
      ) : null}
      {space.deletion ? (
        <FactCard
          title="Exclusão agendada pelo dono"
          description="A equipe do espaço não entra, envios e links estão parados e o plano não renova. O dono pode desfazer até a data. Para desfazer a pedido dele, use Reativar em Dados e LGPD; passada a data, Excluir de vez fica lá também."
        >
          <Fact label="Pedido por" value={space.deletion.requestedByName ?? "—"} />
          <Fact label="Pedido" value={<RelativeTime date={space.deletion.requestedAt} />} />
          <Fact label="Excluir de vez a partir de" value={<RelativeTime date={space.deletion.purgeAfter} />} />
        </FactCard>
      ) : null}
      <StatGrid>
        <StatCard label="Alunos ativos" value={space.studentsActive} sub={`de ${space.studentsTotal} no total`} />
        <StatCard label="Turmas ativas" value={space.classesActive} sub={`${space.teachersActive} ${space.teachersActive === 1 ? "professor ativo" : "professores ativos"}`} />
        <StatCard label="Pessoas com acesso" value={space.usersActive} />
        <StatCard label="Cobranças em aberto" value={space.chargesOpen} sub={brl(space.chargesOpenCents)} tone={space.chargesOpen > 0 ? "warning" : "default"} />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <FactCard title="Quem é" description="Contato do dono, para falar com o cliente. Nenhum dado de aluno.">
          <Fact label="Dono" value={space.ownerName ?? "Sem dono ativo"} />
          <Fact
            label="E-mail do dono"
            value={
              space.ownerEmailDisposable ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {space.ownerEmail}
                  <Badge variant="outline" className="border-destructive/40 font-normal text-destructive">
                    E-mail temporário
                  </Badge>
                </span>
              ) : (
                (space.ownerEmail ?? "—")
              )
            }
          />
          <Fact label="Criado" value={<RelativeTime date={space.createdAt} />} />
          <Fact label="Fuso" value={timeZone ?? "Padrão (Brasília)"} />
          <Fact label="Termos de uso" value={space.termsAcceptedAt ? <>{space.termsVersion ?? ""} · aceitos <RelativeTime date={space.termsAcceptedAt} /></> : "Ainda não aceitos"} />
        </FactCard>
        <FactCard title="Atividade">
          <Fact label="Último acesso de alguém" value={<RelativeTime date={space.lastSignInAt} empty="Nunca" />} />
          <Fact label="Última chamada" value={<RelativeTime date={space.lastAttendanceAt} empty="Nunca" />} />
        </FactCard>
      </div>
    </div>
  );
}

const INVOICE_STATUS_LABEL: Record<string, string> = {
  requesting: "Pedindo",
  scheduled: "Agendada",
  synchronized: "Na prefeitura",
  authorized: "Emitida",
  processing_cancellation: "Cancelando",
  canceled: "Cancelada",
  cancellation_denied: "Cancelamento recusado",
  error: "Recusada",
};

async function Subscription({ space, today, canGrant }: { space: Space; today: string; canGrant: boolean }) {
  const [events, grants, invoices] = await Promise.all([
    listPlanEvents(space.id),
    listGrants({ organizationId: space.id, limit: 20 }),
    listPlatformInvoices(space.id),
  ]);
  const situation = planSituation(space.subscription, today);
  return (
    <div className="space-y-6">
      <StatGrid>
        <StatCard label="Plano" value={planName(space.subscription)} />
        <StatCard label="Situação" value={situation.label} sub={situation.detail} />
        <StatCard label="Valor" value={space.subscription?.priceCents ? brl(space.subscription.priceCents) : "—"} />
        <StatCard label="Assinatura no parceiro" value={space.subscription?.asaasSubscriptionId ? "Sim" : "Não"} />
      </StatGrid>

      {canGrant ? (
        <section>
          <SectionHeading title="Ações do plano" description="Cada ação pede o motivo e uma confirmação." />
          <ListContainer>
            {situation.key === "courtesy" ? <RevokeCourtesyForm spaceId={space.id} /> : null}
            {situation.key === "free" || situation.key === "reverted" || situation.key === "courtesy" ? <CourtesyForm spaceId={space.id} /> : null}
            {situation.key === "grace" || situation.key === "overdue" ? <GraceForm spaceId={space.id} /> : null}
            {situation.key !== "free" && situation.key !== "reverted" ? (
              <ForceFreeForm spaceId={space.id} needsPartnerCheck={Boolean(space.subscription?.asaasSubscriptionId) && situation.key !== "courtesy"} />
            ) : null}
          </ListContainer>
        </section>
      ) : null}

      {grants.length > 0 ? (
        <section>
          <SectionHeading title="Concessões do painel" />
          <ListContainer>
            {grants.map((grant) => (
              <ListRow key={grant.id}>
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <p className="min-w-0 break-words font-medium">
                      {GRANT_LABEL[grant.kind]}
                      {grant.endsOn ? <> · termina <RelativeDay day={grant.endsOn} /></> : null}
                      {grant.revokedAt ? <span className="font-normal text-muted-foreground"> (encerrada)</span> : null}
                    </p>
                    <p className="min-w-0 break-words text-sm text-muted-foreground">{grant.reason}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {grant.grantedByName} · <RelativeTime date={grant.createdAt} />
                  </span>
                </div>
              </ListRow>
            ))}
          </ListContainer>
        </section>
      ) : null}

      {invoices.length > 0 ? (
        <section>
          <SectionHeading title="Notas fiscais" description="Recusada: corrija o cadastro no Asaas; a rotina diária pede de novo até 5 vezes." />
          <ListContainer>
            {invoices.map((invoice) => (
              <ListRow key={invoice.id}>
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <p className="min-w-0 break-words font-medium">
                      {INVOICE_STATUS_LABEL[invoice.status] ?? invoice.status} · {brl(invoice.amountCents)}
                      {invoice.invoiceNumber ? ` · nº ${invoice.invoiceNumber}` : ""}
                    </p>
                    <p className="min-w-0 break-words text-sm text-muted-foreground">{invoice.serviceDescription}</p>
                    {invoice.statusDescription ? (
                      <p className="min-w-0 break-words text-sm text-destructive">
                        {invoice.statusDescription}
                        {invoice.attempts > 0 ? ` (${invoice.attempts} tentativa${invoice.attempts > 1 ? "s" : ""})` : ""}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {invoice.pdfUrl ? (
                      <a href={invoice.pdfUrl} target="_blank" rel="noopener noreferrer" className="underline">
                        PDF
                      </a>
                    ) : null}
                    {invoice.pdfUrl ? " · " : ""}
                    <RelativeTime date={invoice.createdAt} />
                  </span>
                </div>
              </ListRow>
            ))}
          </ListContainer>
        </section>
      ) : null}

      <section>
        <SectionHeading title="Histórico do plano" />
        <ListSummaryBar count={events.length} singularLabel="evento" pluralLabel="eventos" />
        <ListContainer emptyState={events.length === 0 ? <EmptyState icon={CreditCard} title="Nenhum evento do plano" /> : undefined} className="mt-2">
          {events.map((e) => (
            <ListRow key={e.id}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <p className="min-w-0 break-words font-medium">{KIND_LABEL[e.kind] ?? e.kind}</p>
                  <p className="min-w-0 break-words text-sm text-muted-foreground">
                    {TIER_LABEL[e.tierBefore ?? "free"] ?? e.tierBefore} → {TIER_LABEL[e.tierAfter ?? "free"] ?? e.tierAfter}
                    {e.amountCents ? ` · ${brl(e.amountCents)}` : ""}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {e.actorName ?? (e.source ? `Sistema (${e.source})` : "—")} · <RelativeTime date={e.createdAt} />
                </span>
              </div>
            </ListRow>
          ))}
        </ListContainer>
      </section>
    </div>
  );
}

async function Health({ spaceId, page, href }: { spaceId: string; page: number; href: (page: number) => string }) {
  const [errors, hooks] = await Promise.all([
    listErrors({ period: "30d", organizationId: spaceId, page }),
    listWebhooks({ organizationId: spaceId, page: 1 }),
  ]);
  return (
    <div className="space-y-6">
      <section>
        <SectionHeading title="Erros dos últimos 30 dias" description="Agrupados e sem dado pessoal. O código é o que o cliente vê na mensagem de erro." />
        <ListSummaryBar count={errors.rows.length} singularLabel="erro" pluralLabel="erros" />
        <ListContainer emptyState={errors.rows.length === 0 ? <EmptyState icon={Activity} title="Nenhum erro neste período" /> : undefined} className="mt-2">
          {errors.rows.map((e) => (
            <ListRow key={e.id} className="relative">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 space-y-0.5">
                  <Link href={`/health/errors/${e.id}`} className="min-w-0 break-words font-medium after:absolute after:inset-0 hover:underline">
                    {e.message}
                  </Link>
                  <p className="break-all font-mono text-[11px] text-muted-foreground">{e.event}</p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <Badge variant="outline" className="font-normal tabular-nums">
                    {e.count} {e.count === 1 ? "vez" : "vezes"}
                  </Badge>
                  <span><RelativeTime date={e.lastSeen} /></span>
                  {e.lastReference ? <code className="break-all font-mono text-[11px]">{e.lastReference}</code> : null}
                </div>
              </div>
            </ListRow>
          ))}
        </ListContainer>
        <Pager page={page} hasNext={errors.hasNext} href={href} />
      </section>
      <section>
        <SectionHeading title="Avisos do parceiro de pagamentos" />
        <ListContainer emptyState={hooks.rows.length === 0 ? <EmptyState icon={Landmark} title="Nenhum aviso recebido" /> : undefined}>
          {hooks.rows.map((w) => (
            <ListRow key={w.id}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 space-y-0.5">
                  <p className="break-all font-mono text-xs">{w.event}</p>
                  {w.outcome ? <p className="min-w-0 break-words text-sm text-muted-foreground">{w.outcome}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="font-normal">
                    {w.status}
                  </Badge>
                  <span><RelativeTime date={w.receivedAt} /></span>
                </div>
              </div>
            </ListRow>
          ))}
        </ListContainer>
      </section>
    </div>
  );
}

const GATEWAY_LABEL: Record<string, string> = { not_configured: "Não configurado", pending: "Em análise no parceiro", approved: "Aprovado", rejected: "Recusado" };

const ASAAS_LABEL: Record<string, string> = {
  PENDING: "Pendente (senha ou documentos)",
  AWAITING_APPROVAL: "Em análise",
  APPROVED: "Aprovada",
  REJECTED: "Recusada",
};

/** Analise da conta no Asaas (25/11/2026; lida pelo app e pelos avisos ACCOUNT_STATUS_*). */
function asaasLabel(settings: Record<string, unknown> | null): React.ReactNode {
  const status = (settings?.onlinePayments as { asaasStatus?: { general?: string; documentation?: string; checkedAt?: string } } | undefined)
    ?.asaasStatus;
  if (!status?.general) return "Sem leitura ainda";
  const docs = status.documentation ? ` · documentos: ${ASAAS_LABEL[status.documentation]?.toLowerCase() ?? status.documentation}` : "";
  return (
    <span>
      {ASAAS_LABEL[status.general] ?? status.general}
      {docs}
      {status.checkedAt ? (
        <>
          {" · "}
          <RelativeTime date={new Date(status.checkedAt)} />
        </>
      ) : null}
    </span>
  );
}

const API_KEY_LABEL: Record<string, string> = {
  expired: "Expirou: o Cobrar online está travado",
  disabled: "Desligada no Asaas: o Cobrar online está travado",
  deleted: "Apagada no Asaas: o Cobrar online está travado",
  unauthorized: "Recusada pelo Asaas: o Cobrar online está travado",
};

/** Chave da subconta (27/11/2026): uso semanal da rotina e avisos ACCESS_TOKEN_*. */
function apiKeyLabel(settings: Record<string, unknown> | null): React.ReactNode {
  const status = (settings?.onlinePayments as { apiKeyStatus?: { state?: string; reason?: string; lastKeepAliveAt?: string } } | undefined)
    ?.apiKeyStatus;
  if (!status?.state) return "Sem conferência ainda";
  if (status.state === "invalid") {
    return <span className="text-destructive">{API_KEY_LABEL[status.reason ?? ""] ?? "Sem valer"}</span>;
  }
  return (
    <span>
      Em uso
      {status.lastKeepAliveAt ? (
        <>
          {" · conferida "}
          <RelativeTime date={new Date(status.lastKeepAliveAt)} />
        </>
      ) : null}
    </span>
  );
}

function Online({ space, canManage }: { space: Space; canManage: boolean }) {
  // Encerramento pedido pelo dono na Zona de perigo (doc product/24 §8.1).
  const closure = (space.settings as { onlinePayments?: { closure?: { status: string; requestedAt?: string; requestedByName?: string; closedAt?: string } } } | null)
    ?.onlinePayments?.closure;
  return (
    <div className="space-y-4">
      {closure ? (
        <section>
          <SectionHeading
            title={closure.status === "closed" ? "Conta de recebimento encerrada" : "Encerramento pedido pelo dono"}
            description={
              closure.status === "closed"
                ? "A cobrança online do espaço fica desligada. Para reabrir, só com uma conta nova."
                : "Saldo zerado e cobranças abertas canceladas no pedido. Encerre a subconta no painel do Asaas e marque aqui."
            }
          />
          <FactCard title="Pedido">
            <Fact label="Pedido por" value={closure.requestedByName ?? "—"} />
            <Fact label="Pedido em" value={<RelativeTime date={closure.requestedAt ? new Date(closure.requestedAt) : null} />} />
            {closure.closedAt ? <Fact label="Encerrada em" value={<RelativeTime date={new Date(closure.closedAt)} />} /> : null}
          </FactCard>
          {closure.status === "requested" && canManage ? (
            <ListContainer className="mt-3">
              <CloseGatewayAccountForm spaceId={space.id} />
              <CancelGatewayClosureForm spaceId={space.id} />
            </ListContainer>
          ) : null}
        </section>
      ) : null}
      <p className="text-sm text-muted-foreground">Últimos 30 dias. Só contagem e valor, sem nome de aluno.</p>
      <StatGrid>
        <StatCard label="Pagamentos recebidos" value={space.online.paidCount} sub={brl(space.online.paidCents)} tone={space.online.paidCount > 0 ? "success" : "default"} />
        <StatCard label="Aguardando o aluno" value={space.online.awaitingCount} />
        <StatCard label="Vencidos ou cancelados" value={space.online.lostCount} tone={space.online.lostCount > 0 ? "warning" : "default"} />
        <StatCard label="Taxa do GestaraHub" value={brl(space.online.platformFeeCents)} />
      </StatGrid>
      <FactCard title="Conta de recebimento">
        <Fact label="Situação" value={space.gatewayStatus?.startsWith("opening:") ? "Abrindo a conta" : (GATEWAY_LABEL[space.gatewayStatus ?? "not_configured"] ?? space.gatewayStatus)} />
        <Fact label="Análise no Asaas" value={asaasLabel(space.settings)} />
        <Fact label="Chave de API" value={apiKeyLabel(space.settings)} />
        <Fact label="Parceiro" value={space.gatewayProvider ?? "—"} />
        <Fact label="Tarifas sincronizadas" value={<RelativeTime date={space.gatewayFeesSyncedAt} empty="Nunca" />} />
      </FactCard>
    </div>
  );
}

async function SupportTab({ space, canAnnotate, canAccess, canReply }: { space: Space; canAnnotate: boolean; canAccess: boolean; canReply: boolean }) {
  const spaceId = space.id;
  // Mensagem da equipe: so com dono ativo e fora da exclusao.
  const canMessage = canReply && Boolean(space.ownerUserId && space.ownerEmail) && space.status !== "deletion_scheduled" && space.status !== "deleted";
  const [{ rows }, notes, macros, recipients] = await Promise.all([
    listThreads({ filter: "all", organizationId: spaceId, page: 1 }),
    listSpaceNotes(spaceId),
    canMessage ? listMacros("team_message") : Promise.resolve([]),
    canMessage ? listTeamMessageRecipients(spaceId, space.ownerUserId) : Promise.resolve([]),
  ]);
  const mine = rows;
  return (
    <div className="space-y-6">
      {canAccess ? <AccessForm spaceId={spaceId} /> : null}
      <section>
        <SectionHeading title="Conversas do suporte">
          {canMessage ? (
            <TeamMessageForm
              spaceId={spaceId}
              recipients={recipients.map((r) => ({ userId: r.userId, name: r.name, profile: r.profile }))}
              macros={macros.map((m) => ({ id: m.id, title: m.title, subject: m.subject, body: m.body }))}
            />
          ) : null}
        </SectionHeading>
        <ListSummaryBar count={mine.length} singularLabel="conversa" pluralLabel="conversas" />
        <ListContainer emptyState={mine.length === 0 ? <EmptyState icon={MessageSquare} title="Nenhuma conversa deste espaço" /> : undefined} className="mt-2">
          {mine.map((thread) => (
            <ListRow key={thread.id} className="relative">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/support/${thread.id}`} className="min-w-0 break-words font-medium after:absolute after:inset-0 hover:underline">
                  <ProtocolTag number={thread.number} className="mr-2 align-middle" />
                  {thread.subject}
                </Link>
                <span className="flex items-center gap-1.5">
                  <StatusBadge status={thread.status} />
                  {thread.urgent ? <UrgentBadge /> : null}
                </span>
              </div>
              <p className="mt-1 break-words text-sm text-muted-foreground">Com {thread.userName}</p>
            </ListRow>
          ))}
        </ListContainer>
      </section>
      <section>
        <SectionHeading title="Anotações internas" description="Só a equipe vê. O cliente nunca vê.">
          {canAnnotate ? <NoteForm spaceId={spaceId} /> : null}
        </SectionHeading>
        <ListContainer emptyState={notes.length === 0 ? <EmptyState icon={ScrollText} title="Nenhuma anotação ainda" /> : undefined}>
          {notes.map((note) => (
            <ListRow key={note.id} actions={canAnnotate ? <NoteActions id={note.id} spaceId={spaceId} pinned={note.pinned} /> : undefined}>
              <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {note.pinned ? (
                  <Badge variant="secondary" className="font-normal">
                    Fixada
                  </Badge>
                ) : null}
                <span>
                  {note.adminName ?? "—"} · <RelativeTime date={note.createdAt} />
                </span>
              </p>
            </ListRow>
          ))}
        </ListContainer>
      </section>
    </div>
  );
}

/** O que o espaço recebeu (15/12/2026, doc technical/34), com o link de cadastro de antes de ele existir. */
async function SpaceEmails({ spaceId, canReply, page, href }: { spaceId: string; canReply: boolean; page: number; href: (page: number) => string }) {
  const [{ rows, total, page: shown }, activation] = await Promise.all([listEmails({ space: spaceId, page }), readSpaceActivation(spaceId)]);
  const info = pageInfo(shown, total);
  return (
    <section>
      <SectionHeading title="E-mails enviados" description="Últimos 180 dias. Enviado quer dizer aceito pelo servidor de e-mail, não lido.">
        {canReply && activation.stopped?.by !== "owner" ? (
          <form action={setSpaceActivationAction}>
            <input type="hidden" name="spaceId" value={spaceId} />
            <input type="hidden" name="stop" value={activation.stopped ? "0" : "1"} />
            <ConfirmSubmit
              title={activation.stopped ? "Voltar a permitir os automáticos?" : "Parar os automáticos deste espaço?"}
              description={activation.stopped ? "O espaço pode receber de novo as dicas de início, no máximo 2 no total." : "O dono deixa de receber as dicas de início. Os outros e-mails continuam."}
              confirmLabel={activation.stopped ? "Permitir" : "Parar"}
            >
              {activation.stopped ? "Permitir automáticos" : "Parar automáticos"}
            </ConfirmSubmit>
          </form>
        ) : null}
      </SectionHeading>
      {activation.stopped ? (
        <p className="mb-3 break-words text-sm text-muted-foreground">
          {activation.stopped.by === "owner" ? "O dono pediu para não receber as dicas automáticas" : `Dicas automáticas paradas por ${activation.stopped.adminName ?? "alguém da equipe"}`},{" "}
          <RelativeTime date={activation.stopped.at} />.
        </p>
      ) : null}
      <ListSummaryBar count={total} singularLabel="e-mail" pluralLabel="e-mails" />
      <ListContainer emptyState={rows.length === 0 ? <EmptyState icon={Mail} title="Nenhum e-mail registrado para este espaço" /> : undefined} className="mt-2">
        <EmailRows rows={rows} />
      </ListContainer>
      <Pager page={shown} hasNext={info.hasNext} totalPages={info.totalPages} href={href} />
    </section>
  );
}

async function PanelAudit({ spaceId }: { spaceId: string }) {
  const rows = await sql()<{ id: string; action: string; admin_name: string | null; reason: string | null; created_at: Date }[]>`
    select id, action, admin_name, reason, created_at from platform.audit_logs where organization_id = ${spaceId} order by created_at desc limit 50`;
  const { auditActionLabel } = await import("@/lib/audit-labels");
  return (
    <div className="space-y-2">
      <ListSummaryBar count={rows.length} singularLabel="registro" pluralLabel="registros" />
      <ListContainer emptyState={rows.length === 0 ? <EmptyState icon={ScrollText} title="O painel ainda não fez nada neste espaço" /> : undefined}>
        {rows.map((row) => (
          <ListRow key={row.id}>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="min-w-0 break-words font-medium">{auditActionLabel(row.action)}</p>
                {row.reason ? <p className="min-w-0 break-words text-sm text-muted-foreground">{row.reason}</p> : null}
              </div>
              <span className="text-xs text-muted-foreground">
                {row.admin_name ?? "—"} · <RelativeTime date={row.created_at} />
              </span>
            </div>
          </ListRow>
        ))}
      </ListContainer>
    </div>
  );
}
