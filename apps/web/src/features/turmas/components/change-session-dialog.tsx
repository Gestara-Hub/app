"use client";

import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { RotateCcw } from "lucide-react";
import type { ClassSessionDetail } from "@gestarahub/contracts";
import { InputText, SelectField, TimeField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { DialogBody, useReportDialogSaving } from "@/components/ui/dialog";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useProfessionals } from "@/features/professionals";
import { useTeamWords } from "@/features/settings";
import { handleFormApiError } from "@/lib/form-errors";
import { toast } from "@/lib/toast";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { substituteLabel, substituteOptions } from "../substitutes";
import { useChangeSession, useUndoSessionChange } from "../hooks/use-turmas";

/**
 * "Alterar aula" (doc product/32, etapa 2, 19/12/2026): outro horario e/ou
 * outra pessoa so nesta data. Substitui o "Trocar professor": trocar so a
 * pessoa e a mesma alteracao. Chamada, reservas e avulsas seguem na aula.
 */

const schema = z
  .object({
    start: z.string().min(1, "Informe o início."),
    end: z.string().min(1, "Informe o fim."),
    instructorId: z.string().min(1, "Selecione quem dá a aula."),
    reason: z.string().max(120, "O motivo pode ter até 120 caracteres."),
  })
  .refine((v) => !v.start || !v.end || v.end > v.start, { path: ["end"], message: "O fim vem depois do início." });
type Values = z.infer<typeof schema>;

function ChangeSessionForm({ session, onClose }: { session: ClassSessionDetail; onClose: () => void }) {
  const team = useTeamWords();
  const { data: professionals = [], isLoading } = useProfessionals({ status: "active" });
  const changeMut = useChangeSession();
  const undoMut = useUndoSessionChange();
  const pending = changeMut.isPending || undoMut.isPending;
  useReportDialogSaving(pending);

  const primaryId = session.primaryInstructorId ?? session.instructorId;
  const primaryName = session.primaryInstructorName ?? session.instructorName;
  const gridStart = session.change?.originalStart ?? session.start;
  const gridEnd = session.change?.originalEnd ?? session.end;

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      start: session.start,
      end: session.end,
      instructorId: session.instructorId,
      reason: session.change?.reason ?? session.substitutionReason ?? "",
    },
  });

  const options = substituteOptions(professionals, session.modalityId, primaryId).map((o) => ({
    value: o.id,
    label: substituteLabel(o),
  }));
  // Quem da a aula hoje pode estar inativo: continua na lista para nao sumir do campo.
  if (!options.some((o) => o.value === session.instructorId)) {
    options.unshift({ value: session.instructorId, label: session.instructorName });
  }

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await changeMut.mutateAsync({
        sessionId: session.id,
        payload: { start: v.start, end: v.end, instructorId: v.instructorId, reason: v.reason.trim() || undefined },
      });
      const same = v.start === gridStart && v.end === gridEnd && v.instructorId === primaryId;
      toast.success(same ? "A aula voltou ao normal." : "Aula alterada.");
      onClose();
    } catch (err) {
      handleFormApiError(err, form, "Não foi possível alterar a aula.");
    }
  });

  const undo = async () => {
    try {
      await undoMut.mutateAsync(session.id);
      toast.success("A aula voltou ao normal.");
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, "Não foi possível desfazer a alteração."));
    }
  };

  // Drawer a direita, como os outros formularios (doc 07 §2.7).
  return (
    <>
      <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
        <SheetTitle className="text-lg font-semibold text-foreground">Alterar aula</SheetTitle>
        <SheetDescription className="text-sm text-muted-foreground">Só nesta data. As outras aulas não mudam.</SheetDescription>
      </SheetHeader>

      <FormProvider {...form}>
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody className="space-y-4">
            <div className="space-y-0.5 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
              <p className="min-w-0 break-words font-medium text-foreground">{session.className}</p>
              <p className="text-muted-foreground">
                {format(parseISO(session.date), "EEEE, dd/MM/yyyy", { locale: ptBR })} · na grade {gridStart} às {gridEnd}
              </p>
              <p className="text-muted-foreground">
                {team.title} titular: <span className="font-medium text-foreground">{primaryName}</span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <TimeField<Values> name="start" label="Início" required disabled={pending} />
              <TimeField<Values> name="end" label="Fim" required disabled={pending} />
            </div>

            <SelectField<Values>
              name="instructorId"
              label="Quem dá a aula"
              required
              options={options}
              disabled={pending || isLoading}
            />

            <InputText<Values>
              name="reason"
              label="Motivo"
              placeholder="Descreva o motivo"
              hint="Aparece na aula, junto da alteração."
              disabled={pending}
            />
          </DialogBody>

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex-row sm:items-center sm:justify-between">
            {session.change ? (
              <Button type="button" variant="outline" onClick={() => void undo()} disabled={pending} className="gap-1.5">
                <RotateCcw className="size-4" />
                Desfazer alteração
              </Button>
            ) : (
              <span />
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <SheetClose asChild>
                <Button type="button" variant="outline" disabled={pending}>
                  Cancelar
                </Button>
              </SheetClose>
              <Button type="submit" disabled={pending}>
                {pending ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </div>
        </form>
      </FormProvider>
    </>
  );
}

export function ChangeSessionDialog({
  open,
  onOpenChange,
  session,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: ClassSessionDetail;
}) {
  const present = useDialogPresence(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        {present ? (
          <ChangeSessionForm
            key={`${session.id}-${session.change?.exceptionId ?? "grade"}`}
            session={session}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
