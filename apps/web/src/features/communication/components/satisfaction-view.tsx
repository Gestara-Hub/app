"use client";

import { useMemo, useState } from "react";
import { useAppRouter } from "@/lib/use-app-router";
import { MessageSquareText, Send, SmilePlus, Star, ThumbsDown, User } from "lucide-react";
import type { SatisfactionAnswerView, SatisfactionGroup, SatisfactionRoundPreview } from "@gestarahub/contracts";
import { formatDate, plural } from "@gestarahub/core/format";
import { dateInSpace } from "@gestarahub/core/date";
import { PageHeader } from "@/components/layout/page-header";
import { BackLink } from "@/components/shared/back-link";
import { FeatureLocked } from "@/components/shared/feature-locked";
import { StatCard } from "@/components/shared/stat-card";
import {
  InitialsAvatar,
  ListContainer,
  ListEmptyState,
  ListRow,
  ListSummaryBar,
  SearchInput,
} from "@/components/shared/list";
import { ListItemActionsMenu, ListItemContextMenu, type ListItemAction } from "@/components/shared/list-item-actions-menu";
import { ConfirmActionDialog } from "@/components/shared/confirm-action-dialog";
import { ModuleEmptyGuide } from "@/components/shared/module-empty-guide";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useHasFeature } from "@/features/auth";
import { useSatisfactionPreview, useSatisfactionRounds, useStartSatisfactionRound } from "../hooks/use-communication";

const GROUP_LABEL: Record<SatisfactionGroup, string> = {
  promoter: "9 e 10",
  passive: "7 e 8",
  detractor: "0 a 6",
};

const GROUP_BADGE: Record<SatisfactionGroup, string> = {
  promoter: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  passive: "border-border bg-muted text-muted-foreground",
  detractor: "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300",
};

function npsTone(nps: number | undefined) {
  if (nps === undefined) return "neutral" as const;
  if (nps >= 50) return "success" as const;
  if (nps < 0) return "danger" as const;
  return "warning" as const;
}

/**
 * Satisfacao dos alunos (doc product/37, Pro): a rodada mais recente com o NPS,
 * os grupos e as respostas; "Enviar pesquisa" abre uma rodada nova.
 */
export function SatisfactionView() {
  const inPlan = useHasFeature()("satisfaction_survey");
  const router = useAppRouter();
  const { data: rounds = [], isPending } = useSatisfactionRounds(inPlan);
  const [askOpen, setAskOpen] = useState(false);
  const { data: preview } = useSatisfactionPreview(inPlan && askOpen);
  const start = useStartSatisfactionRound();
  const [roundId, setRoundId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<"all" | SatisfactionGroup>("all");

  const round = rounds.find((r) => r.roundId === roundId) ?? rounds[0];
  const previous = round ? rounds[rounds.indexOf(round) + 1] : undefined;

  const answers = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return (round?.answers ?? []).filter(
      (a) =>
        (group === "all" || a.group === group) &&
        (!term || a.studentName.toLocaleLowerCase("pt-BR").includes(term) || (a.comment ?? "").toLocaleLowerCase("pt-BR").includes(term)),
    );
  }, [round, search, group]);

  if (!inPlan) {
    return (
      <div className="space-y-6">
        <BackLink fallbackHref="/reports" />
        <FeatureLocked
          title="Pesquisa de satisfação"
          description="Pergunte aos alunos o que acham do espaço e acompanhe a nota (NPS) a cada rodada."
          benefits={["Link de 2 perguntas pelo WhatsApp", "Nota do espaço de -100 a 100", "Aviso de nota baixa para conversar"]}
          icon={<Star className="size-6" />}
        />
      </div>
    );
  }

  async function sendSurvey() {
    const result = await start.mutateAsync().catch(() => null);
    setAskOpen(false);
    if (result) setRoundId(result.roundId);
  }

  const answerActions = (a: SatisfactionAnswerView): ListItemAction[] => [
    { key: "student", label: "Ver ficha do aluno", icon: <User className="size-4" />, onSelect: () => router.push(`/clients/${a.studentId}`) },
  ];

  const hasFilters = group !== "all";
  const rate = round && round.invited > 0 ? Math.round((round.answered / round.invited) * 100) : 0;
  const share = (n: number) => (round && round.answered > 0 ? `${Math.round((n / round.answered) * 100)}% das respostas` : "Sem respostas ainda");

  return (
    <div className="space-y-6">
      <BackLink fallbackHref="/reports" />
      <PageHeader title="Satisfação dos alunos" description="Nota de 0 a 10 e o que melhorar, pelo WhatsApp.">
        <Button onClick={() => setAskOpen(true)} disabled={start.isPending}>
          <Send className="size-4" />
          {start.isPending ? "Enviando..." : "Enviar pesquisa"}
        </Button>
      </PageHeader>
      <ConfirmActionDialog
        open={askOpen}
        onOpenChange={setAskOpen}
        title="Enviar pesquisa"
        description={<SendDescription preview={preview} />}
        confirmLabel={start.isPending ? "Enviando..." : "Enviar"}
        variant="default"
        isPending={start.isPending || !preview || preview.eligible === 0}
        onConfirm={sendSurvey}
      />

      {!isPending && rounds.length === 0 ? (
        <ModuleEmptyGuide
          icon={<Star className="size-6" />}
          title="Nenhuma pesquisa ainda"
          description="Envie a primeira: os alunos matriculados há 60 dias ou mais recebem o link pelo WhatsApp."
        />
      ) : (
        <>
          {rounds.length > 1 && round ? (
            <Select value={round.roundId} onValueChange={setRoundId}>
              <SelectTrigger className="w-full sm:w-64" aria-label="Rodada">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {rounds.map((r) => (
                  <SelectItem key={r.roundId} value={r.roundId}>
                    Rodada de {formatDate(dateInSpace(r.startedAt))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="NPS"
              icon={<Star className="size-4" />}
              iconTone={npsTone(round?.nps)}
              value={round?.nps ?? "–"}
              valueTone={npsTone(round?.nps)}
              sub={previous?.nps !== undefined ? `Rodada anterior: ${previous.nps}` : "De -100 a 100"}
              hint="Porcentagem de notas 9 e 10 menos a de notas 0 a 6."
              action={{ label: "Ver respostas", href: "#respostas" }}
              isLoading={isPending}
            />
            <StatCard
              label="Respostas"
              icon={<MessageSquareText className="size-4" />}
              value={round ? `${round.answered} de ${round.invited}` : "–"}
              sub={round && round.open > 0 ? `${rate}% · ${plural(round.open, "link no prazo", "links no prazo")}` : `${rate}% responderam`}
              action={{ label: "Ver respostas", onClick: () => setGroup("all"), href: "#respostas" }}
              isLoading={isPending}
            />
            <StatCard
              label="Notas 9 e 10"
              icon={<SmilePlus className="size-4" />}
              iconTone="success"
              value={round?.promoters ?? 0}
              sub={share(round?.promoters ?? 0)}
              action={{ label: "Ver quem deu", onClick: () => setGroup("promoter"), href: "#respostas" }}
              active={group === "promoter"}
              isLoading={isPending}
            />
            <StatCard
              label="Notas 0 a 6"
              icon={<ThumbsDown className="size-4" />}
              iconTone="danger"
              value={round?.detractors ?? 0}
              valueTone={(round?.detractors ?? 0) > 0 ? "danger" : "neutral"}
              sub={share(round?.detractors ?? 0)}
              action={{ label: "Ver quem deu", onClick: () => setGroup("detractor"), href: "#respostas" }}
              active={group === "detractor"}
              isLoading={isPending}
            />
          </div>

          <div id="respostas" className="space-y-4 scroll-mt-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <SearchInput
                value={search}
                onChange={setSearch}
                onClear={() => setSearch("")}
                placeholder="Buscar por nome ou comentário..."
                aria-label="Buscar resposta"
              />
              <Select value={group} onValueChange={(v) => setGroup(v as "all" | SatisfactionGroup)}>
                <SelectTrigger className="w-full sm:w-44" aria-label="Nota">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as notas</SelectItem>
                  <SelectItem value="promoter">Notas 9 e 10</SelectItem>
                  <SelectItem value="passive">Notas 7 e 8</SelectItem>
                  <SelectItem value="detractor">Notas 0 a 6</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <ListSummaryBar
              count={answers.length}
              singularLabel="resposta"
              pluralLabel="respostas"
              isLoading={isPending}
              hasFilters={hasFilters}
              onClearFilters={() => setGroup("all")}
            />
            {isPending ? (
              <div className="space-y-2" aria-hidden>
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : answers.length === 0 ? (
              <ListEmptyState
                hasSearch={Boolean(search.trim())}
                hasFilters={hasFilters}
                onClearSearch={() => setSearch("")}
                onClearFilters={() => setGroup("all")}
                emptyGuide={<p className="p-6 text-center text-sm text-muted-foreground">Nenhuma resposta nesta rodada ainda.</p>}
              />
            ) : (
              <ListContainer>
                {answers.map((a) => (
                  <ListItemContextMenu key={a.surveyId} actions={answerActions(a)}>
                    <ListRow>
                      <div className="flex items-start gap-3">
                        <InitialsAvatar name={a.studentName} />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="min-w-0 break-words text-sm font-medium text-foreground">{a.studentName}</span>
                            <Badge variant="outline" className={GROUP_BADGE[a.group]} title={`Notas ${GROUP_LABEL[a.group]}`}>
                              Nota {a.score}
                            </Badge>
                            <span className="text-xs text-muted-foreground">{formatDate(dateInSpace(a.answeredAt))}</span>
                          </div>
                          {a.comment ? <p className="min-w-0 whitespace-pre-line break-words text-sm text-muted-foreground">{a.comment}</p> : null}
                        </div>
                        <ListItemActionsMenu actions={answerActions(a)} title="Ações" ariaLabel={`Ações de ${a.studentName}`} />
                      </div>
                    </ListRow>
                  </ListItemContextMenu>
                ))}
              </ListContainer>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SendDescription({ preview }: { preview: SatisfactionRoundPreview | undefined }) {
  if (!preview) return <span>Contando os alunos...</span>;
  const skipped = [
    preview.recent > 0 ? plural(preview.recent, "recebeu há menos de 90 dias", "receberam há menos de 90 dias") : "",
    preview.tooNew > 0 ? plural(preview.tooNew, "matriculado há menos de 60 dias", "matriculados há menos de 60 dias") : "",
    preview.noContact > 0 ? plural(preview.noContact, "sem autorização do WhatsApp", "sem autorização do WhatsApp") : "",
  ].filter(Boolean);
  return (
    <span className="block space-y-2">
      <span className="block">
        {preview.eligible > 0
          ? `${plural(preview.eligible, "aluno vai", "alunos vão")} receber o link, que vale 14 dias.`
          : "Nenhum aluno para receber agora."}
      </span>
      {preview.eligible > 0 ? (
        <span className="block">
          {preview.mode === "official"
            ? "Sai pelo WhatsApp oficial, no horário permitido."
            : preview.awaitingMeta
              ? "O modelo ainda está em análise na Meta: os envios ficam nos Lembretes do Painel."
              : "Os envios ficam nos Lembretes do Painel, um por aluno."}
        </span>
      ) : null}
      {skipped.length > 0 ? <span className="block text-muted-foreground">Fora desta rodada: {skipped.join(" · ")}.</span> : null}
    </span>
  );
}
