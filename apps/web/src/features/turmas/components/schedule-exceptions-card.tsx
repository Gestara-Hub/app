"use client";

import { useMemo, useState } from "react";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import type { DateISO, Id, ScheduleExceptionView } from "@gestarahub/contracts";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { todayISO } from "@gestarahub/core/date";
import { plural } from "@gestarahub/core/format";
import { addressState, upcomingBrazilHolidays } from "@gestarahub/core/schedule-exceptions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { ListItemActionsMenu, ListItemContextMenu, type ListItemAction } from "@/components/shared/list-item-actions-menu";
import { useCan } from "@/features/auth";
import { useUnit } from "@/features/settings";
import { toast } from "@/lib/toast";
import { useRemoveScheduleException, useScheduleExceptions } from "../hooks/use-turmas";
import { ScheduleExceptionDrawer, type ScheduleExceptionPreset } from "./schedule-exception-drawer";

/**
 * Dias sem aula (doc product/32): a lista do que esta por vir (feriado,
 * recesso, turma parada, ausencia de quem da a aula, aula cancelada), com
 * adicionar e remover. Em Configurações > Horários mostra tudo e sugere os
 * feriados nacionais (nada fecha sozinho); na turma, so o que e dela.
 */

/** Feriados sugeridos por vez (os proximos que ainda nao estao fechados). */
const SUGGESTED_HOLIDAYS = 4;

const brDate = (iso: DateISO) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const ddmm = (iso: DateISO) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function exceptionWhen(e: Pick<ScheduleExceptionView, "startDate" | "endDate">): string {
  return e.startDate === e.endDate ? brDate(e.startDate) : `${brDate(e.startDate)} a ${brDate(e.endDate)}`;
}

function useRemoveWithConfirm() {
  const removeMut = useRemoveScheduleException();
  const { confirm, dialog } = useConfirmAction();
  const remove = async (e: ScheduleExceptionView) => {
    const ok = await confirm({
      title: "Remover dia sem aula?",
      description:
        e.sessionsCount > 0
          ? `${plural(e.sessionsCount, "aula volta", "aulas voltam")} a acontecer (${e.targetLabel}, ${exceptionWhen(e)}). As reservas e a chamada apagadas não voltam.`
          : `${e.targetLabel}, ${exceptionWhen(e)}.`,
      confirmLabel: "Remover",
      variant: "destructive",
    });
    if (!ok) return;
    try {
      await removeMut.mutateAsync(e.id);
      toast.success("Dia sem aula removido.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Não foi possível remover o dia sem aula."));
    }
  };
  return { remove, dialog, isPending: removeMut.isPending };
}

function ExceptionRow({
  exception,
  showTarget,
  canManage,
  isPending,
  onRemove,
}: {
  exception: ScheduleExceptionView;
  showTarget: boolean;
  canManage: boolean;
  isPending: boolean;
  onRemove: (e: ScheduleExceptionView) => void;
}) {
  const actions: ListItemAction[] = canManage
    ? [
        {
          key: "remove",
          label: "Remover",
          icon: <Trash2 className="size-4" />,
          destructive: true,
          disabled: isPending,
          onSelect: () => onRemove(exception),
        },
      ]
    : [];
  const detail = [
    showTarget ? exception.targetLabel : exception.scope === "session" ? `Aula das ${exception.sessionStart}` : null,
    exception.reason,
    exception.sessionsCount > 0 ? plural(exception.sessionsCount, "aula", "aulas") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const row = (
    <li className="flex items-center justify-between gap-3 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium tabular-nums text-foreground">{exceptionWhen(exception)}</p>
        {detail ? <p className="min-w-0 break-words text-xs text-muted-foreground">{detail}</p> : null}
      </div>
      {actions.length > 0 ? (
        <ListItemActionsMenu
          actions={actions}
          title="Ações"
          ariaLabel={`Ações do dia sem aula de ${exceptionWhen(exception)}`}
          variant="ghost"
        />
      ) : null}
    </li>
  );
  if (actions.length === 0) return row;
  return <ListItemContextMenu actions={actions}>{row}</ListItemContextMenu>;
}

/** Cartão de Configurações > Horários: todos os dias sem aula por vir. */
export function ScheduleExceptionsCard() {
  const can = useCan();
  const canView = can("classes:view");
  const canManage = can("classes:manage");
  const today = todayISO();
  const { data, isPending, isError, error } = useScheduleExceptions(undefined, canView);
  const { remove, dialog, isPending: removing } = useRemoveWithConfirm();
  const [preset, setPreset] = useState<ScheduleExceptionPreset | null>(null);
  // Feriados do estado do espaco entram nas sugestoes (19/12/2026).
  const state = addressState(useUnit().data?.address);

  // Feriado ja fechado para o espaco todo nao e sugerido de novo.
  const suggestions = useMemo(() => {
    const closed = (data ?? []).filter((e) => e.scope === "space");
    return upcomingBrazilHolidays(today, state)
      .filter((h) => !closed.some((e) => e.startDate <= h.date && h.date <= e.endDate))
      .slice(0, SUGGESTED_HOLIDAYS);
  }, [data, today, state]);

  if (!canView) return null;
  const rows = data ?? [];
  return (
    <section className="space-y-3" aria-labelledby="days-off-title">
      {dialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 id="days-off-title" className="text-base font-semibold text-foreground">
            Dias sem aula
          </h2>
          <p className="text-sm text-muted-foreground">Feriado, recesso ou ausência. As aulas dessas datas não acontecem.</p>
        </div>
        {canManage ? (
          <Button variant="outline" onClick={() => setPreset({ scope: "space" })}>
            <Plus className="size-4" />
            Adicionar
          </Button>
        ) : null}
      </div>

      {isPending ? (
        <div className="rounded-lg border p-3" aria-busy="true">
          <Skeleton className="h-9 w-full" />
        </div>
      ) : isError ? (
        <p className="text-sm text-destructive" role="alert">
          {getErrorMessage(error, "Não foi possível carregar os dias sem aula.")}
        </p>
      ) : rows.length === 0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
          <CalendarOff className="size-5 shrink-0 stroke-[1.5]" aria-hidden />
          Nenhum dia sem aula por vir.
        </div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.map((e) => (
            <ExceptionRow key={e.id} exception={e} showTarget canManage={canManage} isPending={removing} onRemove={(x) => void remove(x)} />
          ))}
        </ul>
      )}

      {canManage && suggestions.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Próximos feriados. Toque para fechar o espaço na data.</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((h) => (
              <button
                key={h.date}
                type="button"
                onClick={() => setPreset({ scope: "space", startDate: h.date, endDate: h.date, reason: h.name })}
                className="rounded-full border border-border/70 bg-background px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-muted"
              >
                <span className="tabular-nums">{ddmm(h.date)}</span> · {h.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <ScheduleExceptionDrawer
        preset={preset}
        onOpenChange={(open) => {
          if (!open) setPreset(null);
        }}
      />
    </section>
  );
}

/** Na turma: so os dias sem aula dela por vir; sem nenhum, nao aparece. */
export function ClassDaysOffNotice({ classGroupId, canManage }: { classGroupId: Id; canManage: boolean }) {
  const { data } = useScheduleExceptions({ classGroupId });
  const { remove, dialog, isPending } = useRemoveWithConfirm();
  const rows = data ?? [];
  if (rows.length === 0) return dialog;
  return (
    <section aria-label="Dias sem aula da turma" className="space-y-1.5">
      {dialog}
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <CalendarOff className="size-3.5" aria-hidden />
        Sem aula
      </p>
      <ul className="divide-y rounded-lg border">
        {rows.map((e) => (
          <ExceptionRow key={e.id} exception={e} showTarget={false} canManage={canManage} isPending={isPending} onRemove={(x) => void remove(x)} />
        ))}
      </ul>
    </section>
  );
}
