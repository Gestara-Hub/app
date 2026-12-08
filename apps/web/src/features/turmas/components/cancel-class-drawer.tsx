"use client";

import { useCallback, useState } from "react";
import type { ClassGroupView, EnrollmentView, Id } from "@gestarahub/contracts";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { classBillingMode } from "@gestarahub/core/billing";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { useRetainedValue } from "@/lib/use-retained-value";
import { useEnrollments } from "../hooks/use-turmas";
import { CancelEnrollmentForm, RefundQueue, type RefundTarget } from "./cancel-enrollment-drawer";

/**
 * Cancelar a turma (08/12/2026, doc product/11 "Cancelar turma"): a gaveta do
 * "Cancelar matrícula" para todos os alunos ativos de uma vez. Responde o plano,
 * as cobrancas e o que ja foi pago; a turma sai inativada e o estorno escolhido
 * abre depois, um pagamento por vez. Serve a lista de turmas e a tela da turma.
 */
interface CancelClassDrawerProps {
  /** Turma a cancelar; `null` fecha. */
  classGroup: ClassGroupView | null;
  onOpenChange: (open: boolean) => void;
}

function CancelClassContent({ classGroup, onClose, onRefunds }: {
  classGroup: ClassGroupView;
  onClose: () => void;
  onRefunds: (refunds: RefundTarget[]) => void;
}) {
  const enrollments = useEnrollments(classGroup.id);
  // A lista de quando a gaveta abriu (ja atualizada): cancelar esvazia a turma e
  // o conteudo nao pode mudar enquanto a gaveta fecha.
  const [rows, setRows] = useState<EnrollmentView[] | null>(null);
  if (!rows && enrollments.data && !enrollments.isFetching) setRows(enrollments.data);
  if (rows) {
    return (
      <CancelEnrollmentForm
        rows={rows}
        className={classGroup.name}
        // Curso nao muda de turma: o proximo modulo e uma matricula nova (doc product/30 §2).
        wholeClass={{ id: classGroup.id, canMove: classBillingMode(classGroup) !== "course" }}
        onClose={onClose}
        onDone={({ refunds }) => onRefunds(refunds)}
      />
    );
  }
  return (
    <>
      <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
        <SheetTitle className="text-lg font-semibold text-foreground">Cancelar turma</SheetTitle>
        <SheetDescription className="text-sm text-muted-foreground">{classGroup.name}</SheetDescription>
      </SheetHeader>
      <div className="p-6">
        {enrollments.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {getErrorMessage(enrollments.error, "Não foi possível carregar os alunos da turma.")}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground" role="status">
            Carregando os alunos...
          </p>
        )}
      </div>
    </>
  );
}

export function CancelClassDrawer({ classGroup, onOpenChange }: CancelClassDrawerProps) {
  const open = Boolean(classGroup);
  const present = useDialogPresence(open);
  // Fechando, a turma some antes da animacao: guarda a ultima para o conteudo nao piscar.
  const shown = useRetainedValue(classGroup);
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
            <CancelClassContent
              key={shown.id}
              classGroup={shown}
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
