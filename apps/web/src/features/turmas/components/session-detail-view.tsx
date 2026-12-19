"use client";

import { openWhatsApp } from "@/lib/whatsapp";
import { useTeamWords } from "@/features/settings";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAppRouter } from "@/lib/use-app-router";
import { toast } from "@/lib/toast";
import {
  AlertCircle,
  CalendarOff,
  CalendarCheck,
  Check,
  CheckCheck,
  ChevronLeft,
  FileText,
  ClipboardList,
  GraduationCap,
  MessageSquarePlus,
  NotebookPen,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DialogFormFooter, RequiredMark } from "@/components/form";
import { DialogBody } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { ListContainer, ListRow } from "@/components/shared/list";
import { BeltBadge } from "@/components/shared/belt-badge";
import {
  ListItemActionsMenu,
  ListItemContextMenu,
  type ListItemAction,
} from "@/components/shared/list-item-actions-menu";
import { BirthdayBadge } from "@/components/shared/birthday-badge";
import { MinorConsentBadge, isMinorConsentPending } from "@/components/shared/minor-consent-badge";
import { PageActionsMenu } from "@/components/shared/page-actions-menu";
import { BackLink } from "@/components/shared/back-link";
import { LevelChangeBadge } from "@/components/shared/level-change-badge";
import { Combobox } from "@/components/shared/combobox";
import { ageAt, currentLevelOf, resolveModalityTrack, resolveTrackStyle } from "@/lib/progression-tracks";
import { cn } from "@/lib/utils";
import { useModalityVocabulary } from "@/features/settings";
import { useAudioFeedback } from "@/features/preferences";
import { getErrorMessage, getFieldErrors } from "@gestarahub/core/api-error";
import { formatCents, plural } from "@gestarahub/core/format";
import {
  isApiError,
  type AttendanceStatus,
  type ClassSessionDetail,
  type Client,
  type ReservationKind,
  type SessionRosterEntry,
} from "@gestarahub/contracts";
import { useCan, useCurrentUser } from "@/features/auth";
import { useCategories } from "@/features/categories";
import {
  ClassRecordsDialog,
  QuickClientDrawer,
  StudentGraduationDialog,
  StudentRecordsDialog,
  nextClassReminder,
  useClientOptions,
  useClientsByIds,
  useTrialStudents,
} from "@/features/clients";
import { StudentGradesDialog } from "@/features/grades";
import {
  useCancelReservation,
  useClassGroup,
  useClassSession,
  useReserveSession,
  useSaveAttendance,
  useUndoSessionChange,
  useRestoreSession,
} from "../hooks/use-turmas";
import { ChangeSessionDialog } from "./change-session-dialog";
import { ScheduleExceptionDrawer } from "./schedule-exception-drawer";
import { requestScheduleNotice } from "../schedule-notice";
import { calendarHrefFor } from "../calendar-filters";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { minorConsentUrl } from "@/lib/minor-consent-link";
import { dateInSpace } from "@gestarahub/core/date";
import { focusField } from "@/lib/form-errors";
import { useIsClient } from "@/lib/use-is-client";
import { useBeforeUnloadGuard, useHistoryBackGuard, useLeaveLinkGuard } from "@/lib/unsaved-changes";
import {
  attendanceDraftKey,
  clearStoredDraft,
  draftToChanges,
  pruneDraft,
  readStoredDraft,
  writeStoredDraft,
  type AttendanceDraft,
  type StoredAttendanceDraft,
} from "../attendance-draft";

/**
 * Saldo do pacote de quem paga a aula com pacote: "7 de 10 aulas", "Última
 * aula" ou "Sem pacote" (ambar: nao ha pacote valido com saldo para esta aula).
 */
function PackageBalance({ entry }: { entry: SessionRosterEntry }) {
  if (entry.noPackage) {
    return <span className="font-medium text-amber-700 dark:text-amber-400">Sem pacote</span>;
  }
  if (entry.packageTotal === undefined) return null;
  if (entry.packageLastLesson) {
    return <span className="font-medium text-amber-700 dark:text-amber-400">Última aula do pacote</span>;
  }
  return (
    <span title="Aulas restantes no pacote" className="tabular-nums">
      {entry.packageRemaining} de {entry.packageTotal} aulas
    </span>
  );
}

const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  present: "Presente",
  absent: "Faltou",
  justified: "Justificada",
};

/**
 * Chamada que nao chegou a ser salva (app fechado no meio, bateria): oferece
 * continuar de onde parou. Sem nada que mude a aula (salva por outro aparelho),
 * o rascunho some sozinho.
 */
function StoredDraftNotice({
  savedAt,
  changes,
  onContinue,
  onDiscard,
}: {
  savedAt: string;
  changes: number;
  onContinue: () => void;
  onDiscard: () => void;
}) {
  useEffect(() => {
    if (changes === 0) onDiscard();
  }, [changes, onDiscard]);
  if (changes === 0) return null;
  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2"
    >
      <p className="min-w-0 break-words text-sm text-foreground">
        Chamada não salva de {format(parseISO(savedAt), "dd/MM 'às' HH:mm")}. Continuar de onde parou?
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={onDiscard}>
          Descartar
        </Button>
        <Button onClick={onContinue}>Continuar</Button>
      </div>
    </div>
  );
}

export function SessionDetailView({ sessionId }: { sessionId: string }) {
  const team = useTeamWords();
  const { data: session, isLoading, isError, error, refetch, isFetching: sessionFetching } = useClassSession(sessionId);
  const { data: turma } = useClassGroup(session?.classGroupId ?? "");
  const { data: categories } = useCategories();
  // So o cadastro de quem esta na aula (faixa, aniversario, consentimento, evolucao);
  // o "Adicionar aluno nesta aula" escolhe pela lista enxuta (nome).
  const { data: clients } = useClientsByIds(session?.roster.map((r) => r.studentId) ?? []);
  const { data: studentOptions } = useClientOptions({ status: "active" });
  const saveMut = useSaveAttendance();
  const currentUser = useCurrentUser();
  const reserveMut = useReserveSession();
  const cancelReservationMut = useCancelReservation();
  const undoChangeMut = useUndoSessionChange();
  const restoreSessionMut = useRestoreSession();
  const [cancelOpen, setCancelOpen] = useState(false);
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmAction();
  const { playChime } = useAudioFeedback();
  const router = useAppRouter();

  // Avulso/experimental sai da aula (cobranca avulsa em aberto e cancelada);
  // quem entrou pelo pacote recebe a aula de volta.
  async function removeFromSession(studentId: string, studentName: string, byPackage: boolean) {
    const ok = await confirmAction({
      title: "Remover da aula?",
      description: byPackage
        ? `${studentName} sai desta aula. Se a aula já foi gasta do pacote, ela volta.`
        : `${studentName} sai desta aula. Se houver cobrança avulsa em aberto, ela é cancelada.`,
      confirmLabel: "Remover",
      variant: "destructive",
    });
    if (!ok) return;
    cancelReservationMut.mutate(
      { sessionId, studentId },
      {
        onSuccess: () => toast.success("Aluno removido da aula."),
        onError: (err) =>
          toast.error(getErrorMessage(err, "Não foi possível remover o aluno da aula.")),
      },
    );
  }

  const can = useCan();
  // Ficha do aluno: `clients:view`, ou so a dos alunos dele (professor): sem elas, o nome fica sem link.
  const canOpenProfile = can("clients:view") || can("clients:view_own");
  const canMark = can("attendance:mark");
  const canEnroll = can("enrollment:manage");
  const canManage = can("classes:manage");
  // Graduar e registrar a evolucao (a atendente nao; o professor so nas aulas dele).
  const canProgress = can("progression:manage");

  const [addOpen, setAddOpen] = useState(false);
  // Cada abertura comeca do zero (aluno e tipo da inscricao anterior nao ficam).
  const [addKey, setAddKey] = useState(0);
  const [changeOpen, setChangeOpen] = useState(false);
  // Chamada com botao "Salvar" (12/11/2026): os toques ficam so na tela (e num
  // rascunho no aparelho) ate salvar ou concluir; sair antes pergunta.
  const [draft, setDraft] = useState<AttendanceDraft>(new Map());
  const draftKey = attendanceDraftKey(currentUser.id, sessionId);
  // Rascunho de uma visita anterior que o app nao chegou a salvar.
  // Lido so no navegador (o servidor nao tem o armazenamento do aparelho).
  const isClient = useIsClient();
  const [storedResolved, setStoredResolved] = useState(false);
  const storedDraft = useMemo<StoredAttendanceDraft | null>(
    () => (isClient && !storedResolved ? readStoredDraft(draftKey) : null),
    [isClient, storedResolved, draftKey],
  );
  // Guarda o rascunho a cada toque (so depois de responder ao anterior, se havia).
  useEffect(() => {
    if (isClient && !storedDraft) writeStoredDraft(draftKey, draft);
  }, [draft, draftKey, isClient, storedDraft]);
  const dirty = draft.size > 0;
  const askLeave = useCallback(async () => {
    const ok = await confirmAction({
      title: "Sair sem salvar a chamada?",
      description: "As marcações feitas nesta aula serão perdidas.",
      confirmLabel: "Sair sem salvar",
      cancelLabel: "Continuar a chamada",
      highlightAction: "cancel",
    });
    if (ok) clearStoredDraft(draftKey);
    return ok;
  }, [confirmAction, draftKey]);
  useBeforeUnloadGuard(dirty);
  useLeaveLinkGuard(dirty, askLeave);
  useHistoryBackGuard(dirty, askLeave);
  // Dois modais por aluno (Graduação e Registros de aula) e o registro da turma inteira.
  const [graduationClient, setGraduationClient] = useState<Client | null>(null);
  const [recordsClient, setRecordsClient] = useState<Client | null>(null);
  const [gradesClient, setGradesClient] = useState<Client | null>(null);
  const [classRecordsOpen, setClassRecordsOpen] = useState(false);

  const clientById = useMemo(
    () => new Map((clients ?? []).map((c) => [c.id, c])),
    [clients],
  );
  const modalityTrack = useMemo(() => {
    const cat = turma
      ? (categories ?? []).find((c) => c.id === turma.modalityId)
      : (categories ?? []).find((c) => c.name === session?.modalityName);
    if (!cat && !session?.modalityName) return null;
    const track = resolveModalityTrack(
      cat ?? { name: session?.modalityName ?? "" },
    );
    return track.enabled && track.levels.length > 0
      ? { track, modalityId: cat?.id ?? turma?.modalityId ?? "" }
      : null;
  }, [turma, categories, session?.modalityName]);
  // Palavras da modalidade da aula (Faixa ou Nivel), nao da area.
  const vocabulary = useModalityVocabulary(modalityTrack?.track);
  // "Notas" so quando a modalidade da turma tem avaliacoes.
  const hasAssessments = Boolean(
    turma && (categories ?? []).find((c) => c.id === turma.modalityId)?.assessments?.enabled,
  );

  if (isLoading) {
    return <Skeleton className="h-40 w-full rounded-md" />;
  }

  if (!session) {
    const notFound = !isError || (isApiError(error) && error.code === "NOT_FOUND");
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border px-4 py-10 text-center">
        <AlertCircle className="size-8 text-muted-foreground" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">
            {notFound ? "Aula não encontrada" : "Não foi possível carregar a aula"}
          </p>
          <p className="text-sm text-muted-foreground">
            {notFound
              ? "A aula pode não existir mais ou o link está incorreto."
              : getErrorMessage(error, "Tente novamente em instantes.")}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {notFound ? null : (
            <Button onClick={() => void refetch()}>
              <RotateCcw className="size-4" />
              Tentar novamente
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href="/classes/calendar">
              <ChevronLeft className="size-4" />
              Calendário
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  // Lista com os toques ainda nao salvos por cima do que veio do servidor.
  const roster = session.roster.map((r) =>
    draft.has(r.studentId) ? { ...r, attendance: draft.get(r.studentId) ?? undefined } : r,
  );
  const rosterIds = new Set(roster.map((r) => r.studentId));
  // Presenca so faz sentido para aula que ja aconteceu (ou acontece hoje).
  const isFutureSession = session.date > dateInSpace();
  const availableClients = (studentOptions ?? []).filter((c) => !rosterIds.has(c.id));

  const today = dateInSpace();
  const isToday = session.date === today;
  const sessionDate = parseISO(session.date);
  const dateLabel = format(sessionDate, "EEEE, d 'de' MMMM", { locale: ptBR });
  const shortDate = format(sessionDate, "dd/MM");

  // Resumo da chamada (so para aula de hoje ou passada).
  const counts = {
    present: roster.filter((r) => r.attendance === "present").length,
    absent: roster.filter((r) => r.attendance === "absent").length,
    justified: roster.filter((r) => r.attendance === "justified").length,
    pending: roster.filter((r) => !r.attendance).length,
  };

  // Registro de aula: so com trilha na modalidade (os registros ficam nela).
  // Aula futura nao tem registro (so no dia ou depois).
  const recordSession =
    modalityTrack?.modalityId && !isFutureSession
      ? {
          sessionId: session.id,
          date: session.date,
          classGroupId: session.classGroupId,
          classGroupName: session.className,
          modalityId: modalityTrack.modalityId,
          weekdays: turma?.meetingSlots.map((slot) => slot.weekday),
        }
      : null;
  const presentStudents = roster
    .filter((r) => r.attendance === "present")
    .map((r) => clientById.get(r.studentId))
    .filter((c): c is Client => Boolean(c));

  // Aula cancelada (doc product/32): continua na tela, sem chamada, com "Reativar aula".
  const isCanceled = session.status === "canceled";
  // Chamada so para aula de hoje ou passada, com permissao.
  const marking = canMark && !isFutureSession && !isCanceled;
  const attendanceBusy = saveMut.isPending;
  const onMarkError = (err: unknown) => {
    toast.error(getErrorMessage(err, "Não foi possível salvar a chamada."));
  };
  const savedAttendance = new Map(session.roster.map((r) => [r.studentId, r.attendance ?? null]));
  // Toque so muda o rascunho; voltar ao que esta salvo tira o aluno dele.
  // Tocar enquanto salva vale: o toque fica no rascunho para o proximo "Salvar".
  const setAttendance = (r: SessionRosterEntry, status?: AttendanceStatus) => {
    // Tocar sem responder ao aviso do rascunho anterior comeca uma chamada nova.
    if (storedDraft) discardStoredDraft();
    if (status === "present") playChime("checkin");
    setDraft((prev) => {
      const next = new Map(prev);
      if ((savedAttendance.get(r.studentId) ?? null) === (status ?? null)) next.delete(r.studentId);
      else next.set(r.studentId, status ?? null);
      return next;
    });
  };
  // Toque na linha = veio. Com a chamada aberta, tocar de novo desmarca; com
  // ela concluida (ninguem a marcar), vira falta. Falta e justificada voltam a presente.
  const tapRow = (r: SessionRosterEntry) => {
    if (r.attendance === "present") {
      setAttendance(r, counts.pending === 0 ? "absent" : undefined);
      return;
    }
    setAttendance(r, "present");
  };

  // Uma gravacao com o rascunho (e, ao concluir, falta para quem ficou sem marcar).
  const saveAttendance = async (extra: Map<string, AttendanceStatus> = new Map()) => {
    // So quem segue na aula (removido da aula com toque pendente fica de fora).
    const changes = draftToChanges(new Map<string, AttendanceStatus | null>([...draft, ...extra])).filter((c) =>
      savedAttendance.has(c.studentId),
    );
    if (changes.length > 0) await saveMut.mutateAsync({ sessionId, changes });
    await refetch();
    // Sai do rascunho so o que foi gravado; um toque feito durante o salvar fica.
    const sent = new Map(changes.map((c) => [c.studentId, c.status]));
    setDraft((prev) => {
      const next = new Map(prev);
      for (const [studentId, status] of prev) if (sent.has(studentId) && sent.get(studentId) === status) next.delete(studentId);
      return next;
    });
  };

  const save = async () => {
    try {
      await saveAttendance();
      toast.success("Chamada salva.");
    } catch (err) {
      onMarkError(err);
    }
  };

  // "Todos vieram": marca os pendentes no rascunho; grava no "Salvar" ou no "Concluir".
  const markAllPresent = () => {
    playChime("checkin");
    setDraft((prev) => {
      const next = new Map(prev);
      for (const r of roster) if (!r.attendance) next.set(r.studentId, "present");
      return next;
    });
  };

  // Concluir: salva o que foi tocado e quem nao foi marcado vira falta. Sem
  // nenhum presente, confirma antes (falta gasta pacote e entra no "Sentimos sua falta").
  const concludeAttendance = async () => {
    if (counts.present === 0) {
      const ok = await confirmAction({
        title: "Ninguém veio?",
        description: `Os ${plural(counts.pending, "aluno fica", "alunos ficam")} com falta.`,
        confirmLabel: "Marcar falta em todos",
        variant: "default",
      });
      if (!ok) return;
    }
    const absences = new Map(
      roster.filter((r) => !r.attendance).map((r) => [r.studentId, "absent" as AttendanceStatus]),
    );
    try {
      await saveAttendance(absences);
      toast.success(
        absences.size > 0
          ? `Chamada concluída. ${plural(absences.size, "falta marcada", "faltas marcadas")}.`
          : "Chamada concluída.",
      );
    } catch (err) {
      onMarkError(err);
    }
  };

  // Rascunho de uma visita anterior: continuar (so o que ainda muda algo) ou descartar.
  const storedChanges = storedDraft ? pruneDraft(storedDraft.changes, savedAttendance) : null;
  const continueStoredDraft = () => {
    if (storedChanges) setDraft(storedChanges);
    setStoredResolved(true);
  };
  const discardStoredDraft = () => {
    clearStoredDraft(draftKey);
    setStoredResolved(true);
  };

  const undoChange = async () => {
    try {
      await undoChangeMut.mutateAsync(session.id);
      toast.success("A aula voltou ao normal.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Não foi possível desfazer a alteração."));
    }
  };

  const restoreSession = async () => {
    const ok = await confirmAction({
      title: "Reativar aula",
      description: `A aula de ${shortDate} às ${session.start} volta a acontecer. As reservas e a chamada apagadas não voltam.`,
      confirmLabel: "Reativar aula",
    });
    if (!ok) return;
    try {
      await restoreSessionMut.mutateAsync(session.id);
      toast.success("Aula reativada.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Não foi possível reativar a aula."));
    }
  };
  // De onde veio o cancelamento, quando nao foi so desta aula.
  const cancellationOrigin =
    session.cancellation?.scope === "space"
      ? "Espaço fechado nesta data"
      : session.cancellation?.scope === "instructor"
        ? `${team.title} ausente`
        : session.cancellation?.scope === "class"
          ? "Turma sem aula nesta data"
          : null;

  const whenLabel = `${isToday ? "Hoje" : dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)}, ${session.start}`;
  // Avulso e experimental podem entrar mesmo com a aula lotada (o professor aceita);
  // sem avulso na turma, o dialogo so oferece experimental.
  const canAddStudent = canEnroll && !isCanceled;
  const addDisabledReason =
    availableClients.length === 0 ? "Todos os alunos ativos já estão nesta aula." : null;

  const handleAddStudent = (
    input: {
      studentId: string;
      kind: ReservationKind;
      amountCents: number;
    },
    onFieldError: (message: string) => void,
  ) => {
    reserveMut.mutate(
      {
        classGroupId: session.classGroupId,
        sessionId,
        studentId: input.studentId,
        kind: input.kind,
        amountCents: input.amountCents,
      },
      {
        onSuccess: (reservation) => {
          toast.success(
            input.kind === "trial"
              ? "Aluno inscrito como experimental."
              : input.kind === "package"
                ? "Aluno inscrito pelo pacote."
                : reservation.chargeId
                ? "Aluno avulso adicionado com cobrança gerada."
                : "Aluno avulso adicionado.",
          );
          setAddOpen(false);
        },
        onError: (err) => {
          // Erro do servidor por campo fica abaixo do aluno, com foco (doc 07 §2.10).
          const fieldError = getFieldErrors(err)?.[0];
          if (fieldError) onFieldError(fieldError.message);
          else toast.error(getErrorMessage(err, "Erro ao adicionar aluno."));
        },
      },
    );
  };

  const summary = [
    `${counts.present} ${counts.present === 1 ? "presente" : "presentes"}`,
    counts.absent ? `${counts.absent} ${counts.absent === 1 ? "falta" : "faltas"}` : null,
    counts.justified ? `${counts.justified} ${counts.justified === 1 ? "justificada" : "justificadas"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const rollCallHint = isFutureSession
    ? `A chamada abre em ${shortDate}`
    : counts.pending === 0
      ? summary
      : marking
        ? "Toque em quem veio"
        : `${summary} · ${counts.pending} a marcar`;
  const total = roster.length;

  const pageActions: ListItemAction[] = [
    ...(canAddStudent
      ? [
          {
            key: "add-student",
            label: "Adicionar aluno nesta aula",
            icon: <UserPlus className="size-4" />,
            onSelect: () => {
              if (addDisabledReason) {
                toast.info(addDisabledReason);
                return;
              }
              setAddKey((k) => k + 1);
              setAddOpen(true);
            },
          },
        ]
      : []),
    ...(canManage && !isCanceled
      ? [
          {
            key: "change",
            label: "Alterar aula",
            icon: <UserCheck className="size-4" />,
            onSelect: () => setChangeOpen(true),
          },
        ]
      : []),
    ...(canManage && session.change && !isCanceled
      ? [
          {
            key: "undo-change",
            label: "Desfazer alteração",
            icon: <RotateCcw className="size-4" />,
            disabled: undoChangeMut.isPending,
            onSelect: () => void undoChange(),
          },
        ]
      : []),
    {
      key: "class",
      label: "Abrir a turma",
      icon: <Users className="size-4" />,
      onSelect: () => router.push(`/classes/${session.classGroupId}`),
    },
    ...(canManage
      ? isCanceled
        ? [
            {
              key: "restore-session",
              label: "Reativar aula",
              icon: <CalendarCheck className="size-4" />,
              disabled: restoreSessionMut.isPending,
              onSelect: () => void restoreSession(),
            },
          ]
        : [
            {
              key: "cancel-session",
              label: "Cancelar aula",
              icon: <CalendarOff className="size-4" />,
              destructive: true,
              onSelect: () => setCancelOpen(true),
            },
          ]
      : []),
  ];

  return (
    <>
      {confirmDialog}
      <BackLink fallbackHref={calendarHrefFor(session.date)} />

      {/* Cabecalho: quando e quem numa linha; acoes raras no menu */}
      <div className="mb-6 flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{session.className}</h1>
          {/* Pedacos curtos nao quebram no meio ("Carlos / Silva"). */}
          <p className="text-sm text-muted-foreground">
            <span className="whitespace-nowrap">{whenLabel}</span> ·{" "}
            <span className={session.instructorName.length <= 24 ? "whitespace-nowrap" : undefined}>
              {session.instructorName}
            </span>
          </p>
          {/* Aula alterada so nesta data (doc product/32, etapa 2). */}
          {session.change ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <Badge variant="outline" className="border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300">
                Alterada
              </Badge>
              {session.change.originalStart ? <span>antes {session.change.originalStart}</span> : null}
              {session.isSubstitute ? <span>Substitui {session.primaryInstructorName}</span> : null}
              {session.change.reason ? <span className="min-w-0 break-words">{session.change.reason}</span> : null}
            </p>
          ) : null}
        </div>
        <PageActionsMenu label="Mais ações da aula" actions={pageActions} />
      </div>

      {isCanceled ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/40 px-4 py-3"
          role="status"
        >
          <div className="flex min-w-0 items-start gap-3">
            <CalendarOff className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium text-foreground">Aula cancelada</p>
              <p className="min-w-0 break-words text-sm text-muted-foreground">
                {[cancellationOrigin, session.cancellation?.reason].filter(Boolean).join(" · ") ||
                  "Não conta na frequência nem no pacote."}
              </p>
            </div>
          </div>
          {canManage ? (
            <Button variant="outline" onClick={() => void restoreSession()} disabled={restoreSessionMut.isPending}>
              <CalendarCheck className="size-4" />
              Reativar aula
            </Button>
          ) : null}
        </div>
      ) : (
        <>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 className="text-base font-semibold text-foreground">Chamada</h2>
        {total > 0 ? <p className="text-xs text-muted-foreground sm:text-right">{rollCallHint}</p> : null}
      </div>

      {storedDraft && marking ? (
        <StoredDraftNotice
          savedAt={storedDraft.savedAt}
          changes={storedChanges?.size ?? 0}
          onContinue={continueStoredDraft}
          onDiscard={discardStoredDraft}
        />
      ) : null}

      {total === 0 && sessionFetching ? (
        // Aula guardada sem alunos relendo (27/11/2026): carregando, nao "Nenhum aluno".
        <div className="space-y-2 rounded-lg border p-4" aria-busy="true">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : total === 0 ? (
        <ListContainer
          emptyState={
            <div className="flex flex-col items-center gap-2 py-8 text-center text-muted-foreground">
              <Users className="size-8 stroke-[1.5]" />
              <p className="text-sm font-medium">Nenhum aluno nesta aula.</p>
              <p className="text-xs">
                Adicione alunos avulsos ou matricule alunos na turma.
              </p>
            </div>
          }
        >
          {null}
        </ListContainer>
      ) : (
        <ListContainer busy={attendanceBusy}>
          {roster.map((r) => {
            const isEnrolled = r.kind === "enrolled" || !r.kind;
            const isTrial = r.kind === "trial";
            const isPackage = r.kind === "package";
            const student = clientById.get(r.studentId);
            const prog =
              modalityTrack && student
                ? student.progressions?.[modalityTrack.modalityId]
                : undefined;
            const currentLvl = modalityTrack
              ? (currentLevelOf(modalityTrack.track, prog, ageAt(student?.birthDate, session.date)) ?? null)
              : null;
            const currentSub = prog?.subLevel ?? 0;
            const isBelt = resolveTrackStyle(modalityTrack?.track) === "belt";
            // "Para a próxima aula" do registro anterior vira o lembrete de hoje.
            const reminder = modalityTrack
              ? nextClassReminder(prog, session.date, {
                  classGroupId: session.classGroupId,
                  weekdays: turma?.meetingSlots.map((slot) => slot.weekday),
                })
              : undefined;
            const markActions: ListItemAction[] = marking
              ? [
                  ...(r.attendance !== "absent"
                    ? [
                        {
                          key: "absent",
                          label: "Marcar falta",
                          icon: <X className="size-4" />,
                          onSelect: () => setAttendance(r, "absent"),
                        },
                      ]
                    : []),
                  ...(r.attendance !== "justified"
                    ? [
                        {
                          key: "justified",
                          label: "Justificar falta",
                          icon: <FileText className="size-4" />,
                          onSelect: () => setAttendance(r, "justified"),
                        },
                      ]
                    : []),
                  ...(r.attendance
                    ? [
                        {
                          key: "clear",
                          label: "Desmarcar",
                          icon: <RotateCcw className="size-4" />,
                          onSelect: () => setAttendance(r, undefined),
                        },
                      ]
                    : []),
                ]
              : [];
            const rowActions: ListItemAction[] = [
              ...markActions,
              ...(student
                ? [
                    ...(recordSession && canProgress
                      ? [
                          {
                            key: "records",
                            label: "Registrar aula",
                            icon: <MessageSquarePlus className="size-4" />,
                            onSelect: () => setRecordsClient(student),
                          },
                        ]
                      : []),
                    // Graduacao e notas no submenu (doc 07 §1.4); a presenca e o registro ficam na 1a camada.
                    {
                      key: "follow-up",
                      label: "Acompanhamento",
                      icon: <ClipboardList className="size-4" />,
                      children: [
                        ...(canProgress
                          ? [
                              {
                                key: "graduation",
                                label: vocabulary.levelsTitle,
                                icon: <GraduationCap className="size-4" />,
                                onSelect: () => setGraduationClient(student),
                              },
                            ]
                          : []),
                        ...(hasAssessments
                          ? [
                              {
                                key: "grades",
                                label: "Notas",
                                icon: <ClipboardList className="size-4" />,
                                onSelect: () => setGradesClient(student),
                              },
                            ]
                          : []),
                      ],
                    },
                    ...(isMinorConsentPending(student)
                      ? [
                          {
                            key: "minor-consent",
                            label: "Enviar autorização (WhatsApp)",
                            icon: <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />,
                            onSelect: () => {
                              const url = minorConsentUrl(student.id);
                              const guardian =
                                student.guardians?.find((g) => Boolean(g.phone)) || student.guardians?.[0];
                              const targetPhone = guardian?.phone || student.phone;
                              const greeting = guardian?.name ? `, ${guardian.name}` : "";
                              const msg = `Olá${greeting}! Segue o link de autorização de matrícula e LGPD do aluno(a) ${student.name}:\n\n${url}\n\nPor favor, acesse o link para conferir e confirmar pelo celular. Obrigado!`;

                              if (targetPhone) {
                                const cleanPhone = targetPhone.replace(/\D/g, "");
                                const phoneWithCountry = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;
                                openWhatsApp(`https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(msg)}`);
                              } else {
                                if (navigator.clipboard) {
                                  navigator.clipboard.writeText(url);
                                  toast.info(
                                    "Nenhum telefone de contato encontrado. Link copiado para a área de transferência."
                                  );
                                }
                              }
                            },
                          },
                        ]
                      : []),
                  ]
                : []),
              ...(canOpenProfile
                ? [
                    {
                      key: "profile",
                      label: "Abrir ficha",
                      icon: <UserRound className="size-4" />,
                      onSelect: () => router.push(`/clients/${r.studentId}`),
                    },
                  ]
                : []),
              ...(!isEnrolled && canEnroll
                ? [
                    {
                      key: "remove",
                      label: "Remover da aula",
                      icon: <UserMinus className="size-4" />,
                      destructive: true,
                      disabled: cancelReservationMut.isPending,
                      onSelect: () => void removeFromSession(r.studentId, r.studentName, isPackage),
                    },
                  ]
                : []),
            ];
            const absentLike = r.attendance === "absent" || r.attendance === "justified";

            const row = (
              <ListRow
                key={r.studentId}
                onClick={marking ? () => tapRow(r) : undefined}
                // Nome explicito do botao da chamada (11/11/2026): o pedaco sr-only
                // dentro do nome saia com espaco a mais no Chrome novo ("Ana : sem marcação").
                aria-label={marking ? `${r.studentName}: ${r.attendance ? ATTENDANCE_LABEL[r.attendance] : "sem marcação"}` : undefined}
                actions={
                  absentLike || rowActions.length > 0 ? (
                    <>
                      {absentLike ? (
                        <span
                          className={cn(
                            "text-xs font-medium",
                            r.attendance === "absent"
                              ? "text-red-600 dark:text-red-400"
                              : "text-amber-700 dark:text-amber-400",
                          )}
                        >
                          {ATTENDANCE_LABEL[r.attendance as AttendanceStatus]}
                        </span>
                      ) : null}
                      {rowActions.length > 0 ? (
                        <ListItemActionsMenu
                          title="Mais opções"
                          ariaLabel={`Ações de ${r.studentName}`}
                          variant="ghost"
                          actions={rowActions}
                        />
                      ) : null}
                    </>
                  ) : undefined
                }
              >
                <div className="flex items-center gap-3">
                  {/* Circulo de presenca: vazio = sem marcar; verde = veio */}
                  {isFutureSession ? null : (
                    <span
                      aria-hidden
                      className={cn(
                        "inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                        r.attendance === "present"
                          ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
                          : "border-border text-transparent",
                      )}
                    >
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-foreground">
                      {r.studentName}
                    </p>
                    {/* Nivel em texto (faixa mantem a cor) e so o que foge do padrao */}
                    <div
                      aria-hidden="true"
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
                    >
                      {currentLvl ? (
                        isBelt ? (
                          <BeltBadge
                            name={currentLvl.name}
                            color={currentLvl.color}
                            variant="belt"
                            subLevel={currentSub}
                            maxSubLevels={currentLvl.maxSubLevels}
                            size="xs"
                          />
                        ) : (
                          <span>
                            {currentLvl.name}
                            {currentSub > 0 ? ` · ${currentSub}ª etapa` : ""}
                          </span>
                        )
                      ) : null}
                      {isTrial ? (
                        <span className="font-medium text-purple-600 dark:text-purple-400">Experimental</span>
                      ) : isPackage ? (
                        <span>Pacote</span>
                      ) : !isEnrolled ? (
                        <span className="font-medium text-amber-700 dark:text-amber-400">Avulso</span>
                      ) : null}
                      <PackageBalance entry={r} />
                      <BirthdayBadge birthDate={student?.birthDate} date={session.date} showUpcoming compact />
                      <MinorConsentBadge client={student} compact />
                      <LevelChangeBadge level={currentLvl} birthDate={student?.birthDate} levelWord={vocabulary.level} />
                    </div>
                    {reminder ? (
                      <p
                        aria-hidden="true"
                        className="flex items-start gap-1 pt-0.5 text-xs text-amber-800 dark:text-amber-300"
                      >
                        <NotebookPen className="mt-0.5 size-3 shrink-0" aria-hidden />
                        Para hoje: {reminder}
                      </p>
                    ) : null}
                  </div>
                </div>
              </ListRow>
            );
            if (rowActions.length === 0) return row;
            return (
              <ListItemContextMenu key={r.studentId} actions={rowActions}>
                {row}
              </ListItemContextMenu>
            );
          })}
        </ListContainer>
      )}

      {/* Uma acao por vez embaixo: concluir a chamada, depois registrar a aula */}
      {total > 0 && marking ? (
        <div className="sticky bottom-4 z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 shadow-md">
          {counts.pending === 0 && !dirty ? (
            <>
              <p className="text-sm text-foreground">Chamada concluída.</p>
              {recordSession && canProgress && presentStudents.length > 0 ? (
                <Button variant="outline" onClick={() => setClassRecordsOpen(true)}>
                  <MessageSquarePlus className="size-4" />
                  {presentStudents.some((c) =>
                    c.progressions?.[recordSession.modalityId]?.evaluations.some((e) => e.sessionId === session.id),
                  )
                    ? "Editar registro da aula"
                    : "Registrar a aula"}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {counts.present} de {total} {total === 1 ? "presente" : "presentes"}
                {dirty ? (
                  <span className="font-medium text-amber-700 dark:text-amber-400"> · não salva</span>
                ) : null}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {counts.present === 0 && counts.pending > 0 ? (
                  <Button variant="outline" onClick={markAllPresent} disabled={attendanceBusy}>
                    <CheckCheck className="size-4" />
                    Todos vieram
                  </Button>
                ) : null}
                {dirty ? (
                  <Button
                    variant={counts.pending > 0 ? "outline" : "default"}
                    onClick={() => void save()}
                    disabled={attendanceBusy}
                  >
                    {attendanceBusy ? "Salvando..." : "Salvar"}
                  </Button>
                ) : null}
                {counts.pending > 0 ? (
                  <Button onClick={() => void concludeAttendance()} disabled={attendanceBusy}>
                    {attendanceBusy ? "Salvando..." : "Concluir chamada"}
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
        </>
      )}
      <ScheduleExceptionDrawer
        preset={
          cancelOpen
            ? {
                scope: "session",
                classGroupId: session.classGroupId,
                // A aula e identificada pelo horario da grade, mesmo alterada.
                sessionStart: session.change?.originalStart ?? session.start,
                startDate: session.date,
                endDate: session.date,
                subtitle: `${session.className} · ${whenLabel}`,
                lockScope: true,
                // So a aula de hoje: o modelo "Aula cancelada" fala em "aula de hoje".
                onCreated: isToday
                  ? () =>
                      requestScheduleNotice({
                        kind: "class_canceled",
                        classGroupId: session.classGroupId,
                        className: session.className,
                        slotsText: `hoje, ${session.start}`,
                        extraStudents: session.roster
                          .filter((r) => r.kind && r.kind !== "enrolled")
                          .map((r) => ({ studentId: r.studentId, studentName: r.studentName })),
                      })
                  : undefined,
              }
            : null
        }
        onOpenChange={setCancelOpen}
      />
      <StudentGraduationDialog
        client={graduationClient}
        open={Boolean(graduationClient)}
        onOpenChange={(open) => {
          if (!open) setGraduationClient(null);
        }}
        initialModalityId={modalityTrack?.modalityId}
      />
      <StudentGradesDialog
        client={gradesClient}
        open={Boolean(gradesClient)}
        onOpenChange={(open) => {
          if (!open) setGradesClient(null);
        }}
        initialModalityId={turma?.modalityId}
      />
      <StudentRecordsDialog
        client={recordsClient}
        open={Boolean(recordsClient)}
        onOpenChange={(open) => {
          if (!open) setRecordsClient(null);
        }}
        context={recordSession ?? undefined}
      />
      <ClassRecordsDialog
        open={classRecordsOpen}
        onOpenChange={setClassRecordsOpen}
        session={recordSession}
        students={presentStudents}
      />

      {/* Diálogo para Adicionar Aluno Avulso / Experimental */}
      <AddStudentSessionDialog
        key={addKey}
        open={addOpen}
        onOpenChange={setAddOpen}
        session={session}
        availableClients={availableClients}
        onAdd={handleAddStudent}
        isPending={reserveMut.isPending}
      />

      {/* "Alterar aula": horário e quem dá a aula, só nesta data. */}
      <ChangeSessionDialog open={changeOpen} onOpenChange={setChangeOpen} session={session} />
    </>
  );
}

/** Opcao do tipo de inscricao na aula (avulsa, pacote ou experimental). */
function KindOption({
  selected,
  onSelect,
  title,
  description,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  description: string;
}) {
  // Uma opcao por linha (o drawer e estreito): marcador a esquerda, titulo e a linha de explicacao.
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border/70 bg-background hover:border-border hover:bg-muted/40",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-primary" : "border-border",
        )}
      >
        {selected ? <span className="size-2 rounded-full bg-primary" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}

function AddStudentSessionDialog({
  open,
  onOpenChange,
  session,
  availableClients,
  onAdd,
  isPending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: ClassSessionDetail;
  availableClients: { id: string; name: string }[];
  onAdd: (
    input: {
      studentId: string;
      kind: ReservationKind;
      amountCents: number;
    },
    onFieldError: (message: string) => void,
  ) => void;
  isPending: boolean;
}) {
  const [studentId, setStudentId] = useState("");
  // Erro junto do campo, nao num aviso que some (achado 40).
  const [studentError, setStudentError] = useState<string | null>(null);
  // Cadastro rapido (09/11/2026): quem chegou para a experimental entra so com o
  // nome. O aluno novo ja fica escolhido, como experimental, ate a lista recarregar.
  const [quickOpen, setQuickOpen] = useState(false);
  // Aluno que ja fez experimental e nao voltou: entra como experimental de novo.
  const { data: trialStudents } = useTrialStudents(open);
  const isTrialStudent = (id: string) => (trialStudents ?? []).some((t) => t.studentId === id && t.stage === "trial");
  const [justCreated, setJustCreated] = useState<{ id: string; name: string } | null>(null);
  const candidates = session.packageCandidates;
  const hasPackages = candidates.length > 0;
  const [chosenKind, setKind] = useState<ReservationKind>(
    session.allowDropin ? "dropin" : hasPackages ? "package" : "trial",
  );
  // Turma sem avulso nao oferece avulsa; sem aluno com pacote, nao oferece pacote.
  const kind: ReservationKind =
    (chosenKind === "dropin" && !session.allowDropin) || (chosenKind === "package" && !hasPackages)
      ? "trial"
      : chosenKind;
  const defaultPrice = session.sessionPriceCents ?? 0;
  const isCandidate = (id: string) => candidates.some((c) => c.studentId === id);
  const options =
    kind === "package"
      ? candidates.map((c) => ({
          value: c.studentId,
          label: `${c.studentName} · ${c.remaining === 1 ? "1 aula" : `${c.remaining} aulas`} no pacote`,
        }))
      : [
          ...(justCreated && !availableClients.some((c) => c.id === justCreated.id) ? [justCreated] : []),
          ...availableClients,
        ].map((c) => ({ value: c.id, label: c.name }));

  // Aluno com pacote para esta aula entra pelo pacote (sem cobranca avulsa).
  const chooseStudent = (id: string) => {
    setStudentId(id);
    setStudentError(null);
    if (id && isCandidate(id) && kind === "dropin") setKind("package");
    else if (id && isTrialStudent(id)) setKind("trial");
  };
  const chooseKind = (next: ReservationKind) => {
    setKind(next);
    if (next === "package" && studentId && !isCandidate(studentId)) setStudentId("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      setStudentError("Selecione o aluno.");
      focusField("session-add-student");
      return;
    }
    onAdd(
      {
        studentId,
        kind,
        amountCents: kind === "dropin" ? defaultPrice : 0,
      },
      (message) => {
        setStudentError(message);
        focusField("session-add-student");
      },
    );
  };

  // Substantivos no mesmo formato (11/11/2026): "Entra como pelo pacote" quebrava
  // a frase na turma sem avulso, que tambem deixou de ser avisada.
  const kinds = [
    session.allowDropin ? "aula avulsa" : null,
    hasPackages ? "pacote" : null,
    "experimental",
  ].filter(Boolean) as string[];
  const kindsText = kinds.length === 1 ? kinds[0] : `${kinds.slice(0, -1).join(", ")} ou ${kinds[kinds.length - 1]}`;
  const noDropin = session.allowDropin ? "" : " Turma sem aula avulsa.";

  // Drawer a direita, como os outros formularios (doc 07 §2.7; pedido de 31/10/2026).
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
          <SheetTitle className="text-lg font-semibold text-foreground">Adicionar aluno nesta aula</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            Aula de {format(parseISO(session.date), "EEEE, dd/MM", { locale: ptBR })}. Entra como {kindsText}.{noDropin}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="session-add-student">
                <span>
                  Aluno
                  <RequiredMark />
                </span>
              </Label>
              <Combobox
                id="session-add-student"
                value={studentId}
                onChange={chooseStudent}
                options={options}
                placeholder="Selecione o aluno"
                searchPlaceholder="Buscar aluno..."
                emptyMessage="Nenhum aluno encontrado."
                ariaLabel="Aluno"
                invalid={Boolean(studentError)}
                ariaDescribedBy={studentError ? "session-add-student-error" : undefined}
              />
              {studentError ? (
                <p id="session-add-student-error" role="alert" className="text-xs text-destructive">
                  {studentError}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => setQuickOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                <UserPlus className="size-3.5" aria-hidden />
                Cadastrar aluno novo
              </button>
            </div>

            <div className="space-y-1.5">
              <Label>
                <span>
                  Tipo de inscrição
                  <RequiredMark />
                </span>
              </Label>
              <div className="space-y-2">
                {session.allowDropin ? (
                  <KindOption
                    selected={kind === "dropin"}
                    onSelect={() => chooseKind("dropin")}
                    title="Aula avulsa"
                    description={defaultPrice > 0 ? `Gera cobrança de ${formatCents(defaultPrice)}` : "Sem valor configurado na turma"}
                  />
                ) : null}
                {hasPackages ? (
                  <KindOption
                    selected={kind === "package"}
                    onSelect={() => chooseKind("package")}
                    title="Pacote"
                    description="Usa 1 aula do pacote do aluno"
                  />
                ) : null}
                <KindOption
                  selected={kind === "trial"}
                  onSelect={() => chooseKind("trial")}
                  title="Experimental"
                  description="Cortesia, sem cobrança"
                />
              </div>
            </div>

            {kind === "dropin" ? (
              // So leitura: o valor vem da turma (muda em Turmas, editar).
              <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">Valor da cobrança</p>
                  <p className="text-xs text-muted-foreground">Configurado na turma, para aulas avulsas.</p>
                </div>
                <p className="shrink-0 text-base font-semibold tabular-nums">{formatCents(defaultPrice)}</p>
              </div>
            ) : null}
          </DialogBody>
          <DialogFormFooter isPending={isPending} className="shrink-0 border-t border-border/40 bg-background p-6 pt-4" />
        </form>
      </SheetContent>
      <QuickClientDrawer
        open={quickOpen}
        onOpenChange={setQuickOpen}
        onCreated={(client) => {
          setJustCreated({ id: client.id, name: client.name });
          setStudentId(client.id);
          setStudentError(null);
          setKind("trial");
        }}
      />
    </Sheet>
  );
}
