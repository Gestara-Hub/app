"use client";

import { useRetainedValue } from "@/lib/use-retained-value";
import { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  MessageCircle,
  MessageSquarePlus,
  RefreshCw,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { toast } from "@/lib/toast";
import type { MessageLog, MessageLogFilter, MessageLogGroup, MessageLogKind, MessageLogStatus } from "@gestarahub/contracts";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { formatDateTime, formatPhone } from "@gestarahub/core/format";
import { relativeDateLabel, dateInSpace } from "@gestarahub/core/date";
import {
  InitialsAvatar,
  ListContainer,
  ListEmptyState,
  ListRow,
  ListSummaryBar,
  PaginationBar,
  SearchInput,
} from "@/components/shared/list";
import {
  ListItemActionsMenu,
  ListItemContextMenu,
  type ListItemAction,
} from "@/components/shared/list-item-actions-menu";
import { ModuleEmptyGuide } from "@/components/shared/module-empty-guide";
import { SectionBar } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAppRouter } from "@/lib/use-app-router";
import { assistedSendResolves, messageFailureText } from "@/lib/whatsapp/meta-error-text";
import { whatsappDigits, withBrazilMobileNine } from "@gestarahub/core/phone";
import { useCan } from "@/features/auth";
import {
  useMessageLogGroups,
  useMessageLogsPage,
  useRetryMessage,
  useWhatsAppConnection,
  useWhatsAppSend,
} from "../hooks/use-communication";
import { useUserPreferences } from "@/features/preferences";
import { STATUS_META, TRIGGER_META } from "../message-meta";
import { MessageBubble } from "./message-bubble";
import { SendMessageDialog, type MessageRecipient } from "./send-message-dialog";

type KindFilter = MessageLogKind;
type PeriodFilter = "all" | "today" | "7d" | "month";

const STATUS_FILTERS: { value: "all" | MessageLogStatus; label: string }[] = [
  { value: "all", label: "Todos os status" },
  { value: "opened", label: "Aberto no WhatsApp" },
  { value: "queued", label: "Na fila" },
  { value: "sent", label: "Enviada" },
  { value: "delivered", label: "Entregue" },
  { value: "read", label: "Lida" },
  { value: "failed", label: "Falhou" },
];

const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: "all", label: "Todos os tipos" },
  { value: "billing", label: "Cobrança" },
  { value: "retention", label: "Relacionamento" },
  { value: "notices", label: "Avisos" },
  { value: "manual", label: "Avulsa" },
];

const PERIOD_FILTERS: { value: PeriodFilter; label: string }[] = [
  { value: "all", label: "Todo o período" },
  { value: "today", label: "Hoje" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "month", label: "Este mês" },
];

function periodRange(period: PeriodFilter): { dateFrom?: string; dateTo?: string } {
  if (period === "all") return {};
  const today = dateInSpace();
  if (period === "today") return { dateFrom: today, dateTo: today };
  if (period === "month") return { dateFrom: `${today.slice(0, 7)}-01`, dateTo: today };
  const anchor = new Date(`${today}T12:00:00Z`);
  anchor.setUTCDate(anchor.getUTCDate() - 6);
  return { dateFrom: anchor.toISOString().slice(0, 10), dateTo: today };
}

/** Os tiques do WhatsApp: enviada ✓, entregue e lida ✓✓ (a cor diferencia a lida). */
const STATUS_ICON: Record<MessageLogStatus, LucideIcon> = {
  opened: ExternalLink,
  queued: Clock,
  sent: Check,
  delivered: CheckCheck,
  read: CheckCheck,
  failed: AlertCircle,
};

export function MessageStatusBadge({ status }: { status: MessageLogStatus }) {
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        STATUS_META[status].className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {STATUS_META[status].label}
    </span>
  );
}

export function phoneLabel(phone: string): string {
  return formatPhone(phone.replace(/^55(?=\d{10,11}$)/, ""));
}

export function MessageLogsTab({
  initialStatus = "all",
  initialKind = "all",
  initialPeriod = "all",
}: {
  initialStatus?: "all" | MessageLogStatus;
  initialKind?: KindFilter;
  initialPeriod?: PeriodFilter;
} = {}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | MessageLogStatus>(initialStatus);
  const [kind, setKind] = useState<KindFilter>(initialKind);
  const [period, setPeriod] = useState<PeriodFilter>(initialPeriod);
  const [selected, setSelected] = useState<MessageLog | null>(null);
  const { preferences } = useUserPreferences();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(
    () => preferences.pageSizes?.communication ?? preferences.defaultPageSize ?? 25,
  );
  // Agrupado por aluno (doc product/25, 10/12/2026): a pagina e de alunos; as
  // mensagens de cada um vem ao abrir, com os mesmos filtros.
  const filter: MessageLogFilter = {
    search: search.trim() || undefined,
    status,
    kind,
    ...periodRange(period),
  };
  const { data, isPending, isFetching } = useMessageLogGroups({ ...filter, page, pageSize });
  const { data: connection } = useWhatsAppConnection();
  const retryMut = useRetryMessage();
  const official = connection?.mode === "official";
  const whatsapp = useWhatsAppSend();
  // Numero do WhatsApp conectado, com o 9 que a Meta tira (para achar aluno com o mesmo numero).
  const spaceDigits = connection?.phoneNumber
    ? whatsappDigits(withBrazilMobileNine(`+${connection.phoneNumber.replace(/\D/g, "")}`))
    : null;
  const can = useCan();
  const router = useAppRouter();
  const canOpenStudent = can("clients:view");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [composeFor, setComposeFor] = useState<MessageRecipient | null>(null);

  const groups = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalMessages = data?.totalMessages ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const hasSearch = search.trim().length > 0;
  const hasFilters = status !== "all" || kind !== "all" || period !== "all";
  const clearFilters = () => {
    setStatus("all");
    setKind("all");
    setPeriod("all");
    setPage(1);
  };

  function toggle(key: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function retry(log: MessageLog) {
    retryMut.mutate(log.id, {
      onSuccess: () => toast.success(`Mensagem reenviada para ${log.recipientName}.`),
      onError: (err) => toast.error(getErrorMessage(err, "Não foi possível reenviar a mensagem.")),
    });
  }

  /** Recusada pela Meta por algo que o aparelho resolve: abre o WhatsApp com o mesmo texto. */
  function sendFromPhone(log: MessageLog) {
    whatsapp.sendAssisted({
      recipientName: log.recipientName,
      recipientPhone: log.recipientPhone,
      content: log.content,
      trigger: log.trigger,
      ...(log.clientId ? { clientId: log.clientId } : {}),
      ...(log.chargeId ? { chargeId: log.chargeId } : {}),
    });
  }

  /**
   * Acao a vista na mensagem que falhou (10/12/2026): enviar pelo aparelho
   * quando ele resolve (mesmo criterio do toast); senao, reenviar pela Meta.
   */
  function failedActionFor(log: MessageLog): { label: string; run: () => void } | null {
    if (log.status !== "failed") return null;
    if (assistedSendResolves(log.errorReason)) return { label: "Enviar pelo WhatsApp do aparelho", run: () => sendFromPhone(log) };
    return official ? { label: "Reenviar", run: () => retry(log) } : null;
  }

  function messageActionsFor(log: MessageLog): ListItemAction[] {
    return [
      { key: "view", label: "Ver mensagem", icon: <Eye className="size-4" />, onSelect: () => setSelected(log) },
      ...(official && log.status === "failed"
        ? [{ key: "retry", label: "Reenviar", icon: <RefreshCw className="size-4" />, onSelect: () => retry(log) }]
        : []),
    ];
  }

  function groupActionsFor(group: MessageLogGroup): ListItemAction[] {
    const isOpen = open.has(group.key);
    return [
      {
        key: "toggle",
        label: isOpen ? "Fechar mensagens" : "Ver mensagens",
        icon: <ChevronDown className={cn("size-4", isOpen && "rotate-180")} />,
        onSelect: () => toggle(group.key),
      },
      ...(group.clientId && canOpenStudent
        ? [
            {
              key: "student",
              label: "Abrir ficha",
              icon: <UserRound className="size-4" />,
              onSelect: () => router.push(`/clients/${group.clientId}`),
            },
          ]
        : []),
      ...(group.clientId
        ? [
            {
              key: "compose",
              label: "Nova mensagem",
              icon: <MessageSquarePlus className="size-4" />,
              onSelect: () =>
                setComposeFor({ id: group.clientId!, name: group.recipientName, phone: group.recipientPhone }),
            },
          ]
        : []),
    ];
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Buscar por aluno, telefone ou texto..."
          className="lg:max-w-sm"
        />
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as "all" | MessageLogStatus);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-auto sm:min-w-44" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={kind}
            onValueChange={(v) => {
              setKind(v as KindFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-auto sm:min-w-40" aria-label="Tipo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KIND_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={period}
            onValueChange={(v) => {
              setPeriod(v as PeriodFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-auto sm:min-w-40" aria-label="Período">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIOD_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <ListSummaryBar
        count={total}
        singularLabel="aluno"
        pluralLabel="alunos"
        isLoading={isPending}
        hasFilters={hasFilters}
        onClearFilters={clearFilters}
        detail={totalMessages ? ` · ${totalMessages} ${totalMessages === 1 ? "mensagem" : "mensagens"}` : null}
      />

      <ListContainer
        refreshing={isFetching && !isPending}
        emptyState={
          !isPending && groups.length === 0 ? (
            <ListEmptyState
              hasSearch={hasSearch}
              hasFilters={hasFilters}
              onClearSearch={() => {
                setSearch("");
                setPage(1);
              }}
              onClearFilters={clearFilters}
              emptyGuide={
                <ModuleEmptyGuide
                  icon={<MessageCircle className="size-8" />}
                  title="Nenhuma mensagem ainda"
                  description="As mensagens abertas no WhatsApp ou enviadas pelo sistema aparecem aqui."
                />
              }
            />
          ) : undefined
        }
      >
        {isPending
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3.5 w-56 max-w-full" />
                </div>
                <Skeleton className="size-8 shrink-0 rounded-md" />
              </div>
            ))
          : groups.map((group) => {
              const actions = groupActionsFor(group);
              const isOpen = open.has(group.key);
              // Abre e fecha como os Lembretes e as secoes da ficha (doc 07 §1.8,
              // 10/12/2026): a linha inteira e o botao, a seta fica a direita;
              // aberta, ganha fundo e a barra fina a esquerda.
              return (
                <div
                  key={group.key}
                  className={cn(
                    "relative transition-colors duration-300",
                    isOpen &&
                      "bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] dark:bg-[color-mix(in_oklab,var(--muted)_25%,var(--card))]",
                  )}
                >
                  <SectionBar visible={isOpen} />
                  <ListItemContextMenu actions={actions}>
                    {/* Fundo do hover e do foco na linha inteira, com o "⋮" (10/12/2026). */}
                    <div
                      className={cn(
                        "flex items-center gap-1 pr-2 transition-colors has-[button:focus-visible]:bg-muted/60 sm:pr-3",
                        isOpen ? "hover:bg-muted/60" : "hover:bg-muted/40",
                      )}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left focus-visible:outline-none sm:px-5"
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Fechar" : "Ver"} mensagens de ${group.recipientName}`}
                        onClick={() => toggle(group.key)}
                      >
                        <InitialsAvatar name={group.recipientName} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="min-w-0 break-words text-sm font-medium text-foreground">
                              {group.recipientName}
                            </span>
                            {group.failedCount ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                                <AlertCircle className="size-3" aria-hidden />
                                {group.failedCount === 1 ? "1 falhou" : `${group.failedCount} falharam`}
                              </span>
                            ) : null}
                            {sameAsSpace(group.recipientPhone, spaceDigits) ? (
                              // O WhatsApp nao envia de um numero para ele mesmo (10/12/2026).
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                                <AlertCircle className="size-3" aria-hidden />
                                Mesmo número do espaço
                              </span>
                            ) : null}
                          </div>
                          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                            <span>{phoneLabel(group.recipientPhone)}</span>
                            <span>·</span>
                            <span>
                              {group.messageCount} {group.messageCount === 1 ? "mensagem" : "mensagens"}
                            </span>
                            <span>·</span>
                            <span title={formatDateTime(group.lastSentAt)}>
                              última {relativeDateLabel(dateInSpace(group.lastSentAt))}
                            </span>
                          </p>
                        </div>
                        <span className="flex size-9 shrink-0 items-center justify-center" aria-hidden>
                          <ChevronDown
                            className={cn(
                              "size-4 text-muted-foreground transition-transform duration-300",
                              isOpen && "rotate-180 text-foreground",
                            )}
                          />
                        </span>
                      </button>
                      <ListItemActionsMenu
                        actions={actions}
                        title="Ações do aluno"
                        ariaLabel={`Ações de ${group.recipientName}`}
                        variant="ghost"
                      />
                    </div>
                  </ListItemContextMenu>
                  {isOpen ? (
                    <GroupMessages
                      group={group}
                      filter={filter}
                      actionsFor={messageActionsFor}
                      failedActionFor={failedActionFor}
                      onSelect={setSelected}
                    />
                  ) : null}
                </div>
              );
            })}
      </ListContainer>

      {!isPending && groups.length > 0 && (
        <PaginationBar
          screenKey="communication"
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
          }}
          itemLabel="alunos"
        />
      )}

      <MessageDetailSheet message={selected} onOpenChange={(open) => (!open ? setSelected(null) : undefined)} />
      <SendMessageDialog
        open={Boolean(composeFor)}
        onOpenChange={(next) => (!next ? setComposeFor(null) : undefined)}
        recipient={composeFor ?? undefined}
      />
    </div>
  );
}

/** Telefone do aluno igual ao WhatsApp conectado (ou com os mesmos 8 ultimos digitos, por causa do 9). */
function sameAsSpace(phone: string, spaceDigits: string | null): boolean {
  if (!spaceDigits) return false;
  const digits = whatsappDigits(phone) ?? phone.replace(/\D/g, "");
  return digits === spaceDigits || (digits.length >= 8 && spaceDigits.endsWith(digits.slice(-8)));
}

/** Mensagens vistas de um aluno por vez (mais nova primeiro), com "Ver mais". */
const GROUP_PAGE = 10;

function GroupMessages({
  group,
  filter,
  actionsFor,
  failedActionFor,
  onSelect,
}: {
  group: MessageLogGroup;
  filter: MessageLogFilter;
  actionsFor: (log: MessageLog) => ListItemAction[];
  failedActionFor: (log: MessageLog) => { label: string; run: () => void } | null;
  onSelect: (log: MessageLog) => void;
}) {
  const [limit, setLimit] = useState(GROUP_PAGE);
  const { data, isPending, isFetching } = useMessageLogsPage({
    ...filter,
    ...(group.clientId ? { clientId: group.clientId } : { unlinkedPhone: group.unlinkedPhone }),
    page: 1,
    pageSize: limit,
  });
  const logs = data?.items ?? [];
  const remaining = Math.max(0, (data?.total ?? 0) - logs.length);

  return (
    // Texto alinhado ao nome do aluno (respiro do cabecalho + avatar + espaco:
    // 16 + 36 + 12 = 64 px; 68 px a partir de sm) e o "⋮" na mesma coluna do
    // "⋮" do aluno (mesma margem direita do cabecalho), 10/12/2026.
    <div className="pr-2 pb-3 pl-16 sm:pr-3 sm:pl-17">
      {isPending ? (
        <div className="space-y-1.5 py-2">
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-3 w-32" />
        </div>
      ) : (
        <ul className="divide-y divide-border/50">
          {logs.map((log) => {
            const actions = actionsFor(log);
            const failure = log.status === "failed" ? messageFailureText(log.errorReason) : null;
            const otherPhone = log.recipientPhone !== group.recipientPhone;
            return (
              <li key={log.id}>
                <ListItemContextMenu actions={actions}>
                  <ListRow
                    className="px-0 py-2.5 sm:px-0"
                    aria-label={`Mensagem de ${formatDateTime(log.sentAt)}`}
                    onClick={() => onSelect(log)}
                    actions={
                      <ListItemActionsMenu
                        actions={actions}
                        title="Ações da mensagem"
                        ariaLabel={`Ações da mensagem de ${formatDateTime(log.sentAt)}`}
                        variant="ghost"
                      />
                    }
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm text-foreground">{TRIGGER_META[log.trigger]?.label ?? "Mensagem"}</span>
                        <MessageStatusBadge status={log.status} />
                      </div>
                      <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                        <span title={formatDateTime(log.sentAt)}>{relativeDateLabel(dateInSpace(log.sentAt))}</span>
                        {otherPhone ? (
                          <>
                            <span>·</span>
                            <span>{phoneLabel(log.recipientPhone)}</span>
                          </>
                        ) : null}
                      </p>
                      {failure ? <p className="min-w-0 break-words text-xs text-destructive">{failure.text}</p> : null}
                      {(() => {
                        const fix = failedActionFor(log);
                        return fix ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="mt-1.5 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              fix.run();
                            }}
                          >
                            {fix.label}
                          </Button>
                        ) : null;
                      })()}
                    </div>
                  </ListRow>
                </ListItemContextMenu>
              </li>
            );
          })}
        </ul>
      )}
      {remaining > 0 ? (
        <div>
          <Button
            type="button"
            variant="ghost"
            disabled={isFetching}
            onClick={() => setLimit((current) => Math.min(100, current + GROUP_PAGE))}
          >
            {isFetching ? "Carregando..." : `Ver mais ${Math.min(remaining, GROUP_PAGE)}`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Mensagem completa (texto, situacao e data), na gaveta lateral como os outros detalhes. */
export function MessageDetailSheet({
  message,
  onOpenChange,
}: {
  message: MessageLog | null;
  onOpenChange: (open: boolean) => void;
}) {
  const selected = useRetainedValue(message);
  const { data: connection } = useWhatsAppConnection();
  const retryMut = useRetryMessage();
  const canRetry = connection?.mode === "official" && selected?.status === "failed";

  return (
    <Sheet open={Boolean(message)} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
          <SheetTitle className="text-lg font-semibold text-foreground">
            {selected ? TRIGGER_META[selected.trigger]?.label ?? "Mensagem" : "Mensagem"}
          </SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            {selected ? `${selected.recipientName} · ${phoneLabel(selected.recipientPhone)}` : ""}
          </SheetDescription>
        </SheetHeader>
        {selected ? (
          <>
            <DialogBody className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <MessageStatusBadge status={selected.status} />
                <span>{formatDateTime(selected.sentAt)}</span>
              </div>
              <MessageBubble text={selected.content} />
              {selected.status === "opened" ? (
                <p className="text-xs text-muted-foreground">
                  O WhatsApp foi aberto com esta mensagem. O envio é feito por quem estava no aparelho.
                </p>
              ) : null}
              {selected.errorReason ? (
                <FailureNote reason={selected.errorReason} />
              ) : null}
            </DialogBody>
            <DialogFooter className="shrink-0 border-t border-border/40 bg-background px-6 py-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
              {canRetry ? (
                <Button
                  type="button"
                  disabled={retryMut.isPending}
                  onClick={() => {
                    retryMut.mutate(selected.id, {
                      onSuccess: () => {
                        toast.success(`Mensagem reenviada para ${selected.recipientName}.`);
                        onOpenChange(false);
                      },
                      onError: (err) => toast.error(getErrorMessage(err, "Não foi possível reenviar a mensagem.")),
                    });
                  }}
                >
                  <RefreshCw className={cn("size-4", retryMut.isPending && "animate-spin")} />
                  {retryMut.isPending ? "Reenviando..." : "Reenviar"}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Motivo da falha em portugues; o texto original da Meta fica como detalhe tecnico. */
export function FailureNote({ reason }: { reason: string }) {
  const failure = messageFailureText(reason);
  if (!failure) return null;
  return (
    <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
      <p className="break-words text-destructive">{failure.text}</p>
      {failure.detail ? <p className="break-words text-muted-foreground">Detalhe técnico: {failure.detail}</p> : null}
    </div>
  );
}
