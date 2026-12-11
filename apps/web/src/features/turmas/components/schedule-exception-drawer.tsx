"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FormProvider, useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type {
  CreateScheduleException,
  DateISO,
  Id,
  ScheduleExceptionPreview,
  ScheduleExceptionScope,
  TimeISO,
} from "@gestarahub/contracts";
import { getErrorMessage, getFieldErrors } from "@gestarahub/core/api-error";
import { formatCents, plural, pluralWord } from "@gestarahub/core/format";
import { ComboboxField, DateField, InputText, SegmentedChoiceField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { DialogBody, useReportDialogSaving } from "@/components/ui/dialog";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCan } from "@/features/auth";
import { useProfessionals } from "@/features/professionals";
import { useTeamWords } from "@/features/settings";
import { handleFormApiError } from "@/lib/form-errors";
import { toast } from "@/lib/toast";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { useRetainedValue } from "@/lib/use-retained-value";
import { useClassGroups, useCreateScheduleException, useScheduleExceptionPreview } from "../hooks/use-turmas";
import { RefundQueue, type RefundTarget } from "./cancel-enrollment-drawer";

/**
 * Dias sem aula (doc product/32): uma gaveta para cancelar uma aula, parar uma
 * turma por um periodo, ausencia de quem da a aula, feriado e recesso. Muda so
 * para quem e quando; antes de confirmar, mostra o que acontece com as aulas,
 * as reservas, as avulsas e a chamada.
 */

export interface ScheduleExceptionPreset {
  scope: ScheduleExceptionScope;
  classGroupId?: Id;
  instructorId?: Id;
  /** Escopo `session`: inicio da aula, na data `startDate`. */
  sessionStart?: TimeISO;
  startDate?: DateISO;
  endDate?: DateISO;
  reason?: string;
  /** Linha sob o titulo: a turma, ou a aula ("Judô · terça, 29/09 às 15:00"). */
  subtitle?: string;
  /** Aberta pela aula ou pela turma: para quem ja esta decidido. */
  lockScope?: boolean;
  /** Depois de gravar (a tela da aula pergunta se avisa a turma). */
  onCreated?: () => void;
}

const PERIOD_OPTIONS = [
  { value: "day", label: "Um dia" },
  { value: "range", label: "Um período" },
];
const PAID_OPTIONS = [
  { value: "keep", label: "Manter, sem estorno", description: "O pagamento fica como está." },
  { value: "refund", label: "Estornar", description: "Abre o estorno de cada pagamento." },
];
const REASON_MAX = 120;

const schema = z.object({
  scope: z.enum(["space", "class", "instructor", "session"]),
  classGroupId: z.string().optional(),
  instructorId: z.string().optional(),
  period: z.enum(["day", "range"]),
  startDate: z.string().min(1, "Informe a data."),
  endDate: z.string().optional(),
  reason: z.string().trim().max(REASON_MAX, `O motivo pode ter até ${REASON_MAX} caracteres.`).optional(),
  paid: z.enum(["keep", "refund"]).optional(),
});
type FormValues = z.infer<typeof schema>;

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Pedido ao servico, ou `null` enquanto falta algo (sem o motivo: ele nao muda a previa). */
function toInput(v: Partial<FormValues>, sessionStart?: TimeISO): CreateScheduleException | null {
  if (!v.scope || !v.startDate) return null;
  const single = v.scope === "session" || v.period !== "range";
  const endDate = single ? v.startDate : v.endDate;
  if (!endDate || endDate < v.startDate) return null;
  if ((v.scope === "class" || v.scope === "session") && !v.classGroupId) return null;
  if (v.scope === "instructor" && !v.instructorId) return null;
  return {
    scope: v.scope,
    classGroupId: v.scope === "class" || v.scope === "session" ? v.classGroupId : undefined,
    instructorId: v.scope === "instructor" ? v.instructorId : undefined,
    sessionStart: v.scope === "session" ? sessionStart : undefined,
    startDate: v.startDate,
    endDate,
  };
}

/** Valor que so muda depois de `delayMs` parado (a previa nao consulta a cada tecla da data). */
function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function PreviewSummary({ preview, isSession }: { preview: ScheduleExceptionPreview; isSession: boolean }) {
  const lines: string[] = [];
  if (isSession) {
    lines.push("Só esta aula sai. As próximas seguem normais.");
  } else if (preview.sessionsCount === 0) {
    lines.push("Nenhuma aula nessas datas hoje. Vale para as turmas criadas depois.");
  } else {
    const range =
      preview.firstDate && preview.lastDate && preview.firstDate !== preview.lastDate
        ? `, de ${ddmm(preview.firstDate)} a ${ddmm(preview.lastDate)}`
        : preview.firstDate
          ? `, em ${ddmm(preview.firstDate)}`
          : "";
    lines.push(`${plural(preview.sessionsCount, "aula fica", "aulas ficam")} sem acontecer${range}.`);
  }
  if (preview.reservationsCount > 0) {
    lines.push(
      `${plural(preview.reservationsCount, "reserva sai", "reservas saem")} da aula${
        preview.openDropinCharges > 0
          ? ` e ${plural(preview.openDropinCharges, "avulsa em aberto é cancelada", "avulsas em aberto são canceladas")}`
          : ""
      }.`,
    );
  }
  if (preview.markedSessions > 0) {
    lines.push(
      `A chamada de ${plural(preview.markedSessions, "aula", "aulas")} é apagada${
        preview.packageLessonsReturned > 0
          ? ` e ${plural(preview.packageLessonsReturned, "aula volta", "aulas voltam")} para o pacote`
          : ""
      }.`,
    );
  }
  if (preview.closedPayoutSessions > 0) {
    lines.push(
      `${plural(preview.closedPayoutSessions, "aula é", "aulas são")} de mês já fechado no pagamento: o fechamento não muda.`,
    );
  }
  lines.push("Mensalidade e curso não mudam.");
  return (
    <div className="space-y-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm" role="status">
      <ul className="space-y-1 text-foreground">
        {lines.map((line) => (
          <li key={line} className="min-w-0 break-words">
            {line}
          </li>
        ))}
      </ul>
      {!isSession && preview.classes.length > 1 ? (
        <p className="min-w-0 break-words text-xs text-muted-foreground">
          {preview.classes.map((c) => `${c.className} (${c.sessionsCount})`).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

interface FormProps {
  preset: ScheduleExceptionPreset;
  onClose: () => void;
  onRefunds: (refunds: RefundTarget[]) => void;
}

function ScheduleExceptionForm({ preset, onClose, onRefunds }: FormProps) {
  const can = useCan();
  const manageMoney = can("billing:manage");
  const team = useTeamWords();
  const isSession = preset.scope === "session";
  const createMut = useCreateScheduleException();
  useReportDialogSaving(createMut.isPending);

  // A validacao olha a previa carregada: a pergunta do que ja foi pago so e obrigatoria quando existe.
  const previewRef = useRef<ScheduleExceptionPreview | undefined>(undefined);
  const resolver: Resolver<FormValues> = (values, context, options) =>
    zodResolver(
      schema.superRefine((v, ctx) => {
        if (v.scope === "class" && !v.classGroupId) {
          ctx.addIssue({ code: "custom", path: ["classGroupId"], message: "Selecione a turma." });
        }
        if (v.scope === "instructor" && !v.instructorId) {
          ctx.addIssue({ code: "custom", path: ["instructorId"], message: `Selecione o ${team.lower}.` });
        }
        if (v.scope !== "session" && v.period === "range") {
          if (!v.endDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "Informe a data final." });
          else if (v.startDate && v.endDate < v.startDate) {
            ctx.addIssue({ code: "custom", path: ["endDate"], message: "A data final vem depois da inicial." });
          }
        }
        if (manageMoney && (previewRef.current?.paidDropins.length ?? 0) > 0 && !v.paid) {
          ctx.addIssue({ code: "custom", path: ["paid"], message: "Escolha o que fazer com o que já foi pago." });
        }
      }),
    )(values, context, options);

  const form = useForm<FormValues>({
    resolver,
    defaultValues: {
      scope: preset.scope,
      classGroupId: preset.classGroupId ?? "",
      instructorId: preset.instructorId ?? "",
      period: preset.endDate && preset.endDate !== preset.startDate ? "range" : "day",
      startDate: preset.startDate ?? "",
      endDate: preset.endDate ?? "",
      reason: preset.reason ?? "",
    },
  });
  const [scope, classGroupId, instructorId, period, startDate, endDate, reason] = useWatch({
    control: form.control,
    name: ["scope", "classGroupId", "instructorId", "period", "startDate", "endDate", "reason"],
  });

  const pickScope = !preset.lockScope && !isSession;
  const { data: classGroups } = useClassGroups({ status: "active" });
  const { data: professionals } = useProfessionals({ status: "active" });
  const classOptions = useMemo(
    () => (classGroups ?? []).map((g) => ({ value: g.id, label: g.name })),
    [classGroups],
  );
  const instructorOptions = useMemo(
    () => (professionals ?? []).map((p) => ({ value: p.id, label: p.name })),
    [professionals],
  );

  const input = useMemo(
    () => toInput({ scope, classGroupId, instructorId, period, startDate, endDate }, preset.sessionStart),
    [scope, classGroupId, instructorId, period, startDate, endDate, preset.sessionStart],
  );
  const previewInput = useDebounced(input);
  const preview = useScheduleExceptionPreview(previewInput);
  // Enquanto a previa nova nao chega, a antiga nao vale (as perguntas sao de outro pedido).
  const settled = previewInput !== null && previewInput === input && !preview.isFetching;
  const summary = settled && preview.isSuccess ? preview.data : undefined;
  useEffect(() => {
    previewRef.current = summary;
  }, [summary]);
  const previewError = settled && preview.isError ? preview.error : null;
  const paidDropins = summary?.paidDropins ?? [];

  const submit = form.handleSubmit(async (values) => {
    const request = toInput(values, preset.sessionStart);
    if (!request) return;
    try {
      const result = await createMut.mutateAsync({ ...request, reason: values.reason?.trim() || undefined });
      const refunds: RefundTarget[] =
        values.paid === "refund" ? result.paidDropins.map((p) => ({ chargeId: p.chargeId, studentId: p.studentId })) : [];
      const done = isSession
        ? "Aula cancelada."
        : result.sessionsCount > 0
          ? `${plural(result.sessionsCount, "aula fica", "aulas ficam")} sem acontecer.`
          : "Dias sem aula adicionados.";
      toast.success(refunds.length > 0 ? `${done} Agora, o estorno.` : done);
      onRefunds(refunds);
      onClose();
      preset.onCreated?.();
    } catch (err) {
      handleFormApiError(err, form, isSession ? "Não foi possível cancelar a aula." : "Não foi possível adicionar os dias sem aula.");
    }
  });

  const reasonChips = isSession
    ? [`${team.title} ausente`, "Feriado", "Manutenção"]
    : scope === "instructor"
      ? ["Atestado", "Férias", "Viagem"]
      : ["Feriado", "Recesso", "Manutenção"];
  const isPending = createMut.isPending;
  // Erro da previa por campo (ex.: "A turma nao tem aula neste periodo") fica junto do resumo.
  const previewMessage = previewError
    ? (getFieldErrors(previewError)?.[0]?.message ?? getErrorMessage(previewError, "Não foi possível conferir as aulas."))
    : null;

  return (
    <>
      <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
        <SheetTitle className="text-lg font-semibold text-foreground">
          {isSession ? "Cancelar aula" : "Dias sem aula"}
        </SheetTitle>
        <SheetDescription className="min-w-0 break-words text-sm text-muted-foreground">
          {preset.subtitle ?? "Feriado, recesso, turma parada ou ausência de quem dá a aula."}
        </SheetDescription>
      </SheetHeader>

      <FormProvider {...form}>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody className="space-y-4">
            {pickScope ? (
              <SegmentedChoiceField<FormValues>
                name="scope"
                label="Para quem"
                required
                ariaLabel="Para quem vale"
                options={[
                  { value: "space", label: "Espaço todo" },
                  { value: "class", label: "Uma turma" },
                  { value: "instructor", label: `Um ${team.lower}` },
                ]}
                disabled={isPending}
              />
            ) : null}
            {pickScope && scope === "class" ? (
              <ComboboxField<FormValues>
                name="classGroupId"
                label="Turma"
                required
                placeholder="Selecione a turma"
                searchPlaceholder="Buscar turma..."
                emptyMessage="Nenhuma turma ativa."
                options={classOptions}
                disabled={isPending}
              />
            ) : null}
            {pickScope && scope === "instructor" ? (
              <ComboboxField<FormValues>
                name="instructorId"
                label={team.title}
                required
                placeholder={`Selecione o ${team.lower}`}
                searchPlaceholder={`Buscar ${team.lower}...`}
                emptyMessage={`Nenhum ${team.lower} ativo.`}
                hint="As aulas com substituto acontecem."
                options={instructorOptions}
                disabled={isPending}
              />
            ) : null}

            {!isSession ? (
              <>
                <SegmentedChoiceField<FormValues>
                  name="period"
                  label="Quando"
                  required
                  ariaLabel="Um dia ou um período"
                  options={PERIOD_OPTIONS}
                  disabled={isPending}
                />
                <div className={period === "range" ? "grid grid-cols-2 gap-3" : undefined}>
                  <DateField<FormValues>
                    name="startDate"
                    label={period === "range" ? "De" : "Data"}
                    required
                    disabled={isPending}
                  />
                  {period === "range" ? (
                    <DateField<FormValues> name="endDate" label="Até" required min={startDate || undefined} disabled={isPending} />
                  ) : null}
                </div>
              </>
            ) : null}

            <div className="space-y-2">
              <InputText<FormValues> name="reason" label="Motivo" placeholder="Informe o motivo" disabled={isPending} />
              <div className="flex flex-wrap gap-1.5">
                {reasonChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isPending}
                    aria-pressed={reason === chip}
                    onClick={() => form.setValue("reason", chip, { shouldDirty: true, shouldValidate: true })}
                    className="rounded-full border border-border/70 bg-background px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {input === null ? null : previewMessage ? (
              <p className="text-sm text-destructive" role="alert">
                {previewMessage}
              </p>
            ) : summary ? (
              <>
                <PreviewSummary preview={summary} isSession={isSession} />
                {paidDropins.length > 0 ? (
                  <div className="space-y-2">
                    <ul className="space-y-1 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm">
                      {paidDropins.map((p) => (
                        <li key={p.chargeId} className="flex min-w-0 items-baseline justify-between gap-3">
                          <span className="min-w-0 break-words text-foreground">
                            {p.studentName}
                            <span className="text-muted-foreground">
                              {" "}
                              · {p.className}, {ddmm(p.date)}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums text-foreground">{formatCents(p.amountCents)}</span>
                        </li>
                      ))}
                    </ul>
                    {manageMoney ? (
                      <SegmentedChoiceField<FormValues>
                        name="paid"
                        label={`${pluralWord(paidDropins.length, "Avulsa já paga", "Avulsas já pagas")}: ${formatCents(
                          paidDropins.reduce((sum, p) => sum + p.amountCents, 0),
                        )}`}
                        required
                        allowEmpty
                        options={PAID_OPTIONS}
                        ariaLabel="O que fazer com as avulsas já pagas"
                        variant="cards"
                        disabled={isPending}
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {pluralWord(paidDropins.length, "A avulsa já paga continua paga", "As avulsas já pagas continuam pagas")}. O
                        estorno é com quem cuida das cobranças.
                      </p>
                    )}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground" role="status">
                Conferindo as aulas...
              </p>
            )}
          </DialogBody>

          <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex sm:justify-end">
            <SheetClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                {isSession ? "Voltar" : "Cancelar"}
              </Button>
            </SheetClose>
            <Button
              type="submit"
              variant={isSession ? "destructive" : "default"}
              disabled={isPending || (input !== null && !summary)}
            >
              {isSession ? (isPending ? "Cancelando..." : "Cancelar aula") : isPending ? "Salvando..." : "Adicionar"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </>
  );
}

interface ScheduleExceptionDrawerProps {
  /** O que abrir; `null` fecha. */
  preset: ScheduleExceptionPreset | null;
  onOpenChange: (open: boolean) => void;
}

export function ScheduleExceptionDrawer({ preset, onOpenChange }: ScheduleExceptionDrawerProps) {
  const open = Boolean(preset);
  const present = useDialogPresence(open);
  // Fechando, o pedido some antes da animacao: guarda o ultimo para o conteudo nao piscar.
  const shown = useRetainedValue(preset);
  // Cada abertura comeca um formulario novo (mesmo pedido aberto duas vezes).
  const [openCount, setOpenCount] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpenCount((n) => n + 1);
  }
  const [refundQueue, setRefundQueue] = useState<RefundTarget[]>([]);
  // Estorno feito ou pulado: sai da fila (repetir para o mesmo nao muda nada).
  const nextRefund = useCallback(
    (chargeId: Id) =>
      setRefundQueue((queue) => (queue.some((r) => r.chargeId === chargeId) ? queue.filter((r) => r.chargeId !== chargeId) : queue)),
    [],
  );
  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
          onInteractOutside={(event) => event.preventDefault()}
        >
          {present && shown ? (
            <ScheduleExceptionForm
              key={openCount}
              preset={shown}
              onClose={() => onOpenChange(false)}
              onRefunds={setRefundQueue}
            />
          ) : null}
        </SheetContent>
      </Sheet>
      <RefundQueue queue={refundQueue} onDone={nextRefund} />
    </>
  );
}
