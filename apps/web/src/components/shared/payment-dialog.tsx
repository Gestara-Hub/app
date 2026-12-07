"use client";

import { useEffect, type ReactNode } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { DateISO, FileAttachment, PaymentMethod } from "@gestarahub/contracts";
import { DateField, FileDropField, InputText, PaymentMethodField } from "@/components/form";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { DialogBody, useReportDialogSaving } from "@/components/ui/dialog";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { RECEIPT_FILE_RULES, uploadedAttachments } from "@/lib/files";
import { handleFormApiError } from "@/lib/form-errors";
import { paymentFormSchema, type PaymentFormValues } from "@/lib/payment-form";
import { dateInSpace } from "@gestarahub/core/date";

const todayISO = () => dateInSpace();
const defaults = (): Partial<PaymentFormValues> => ({ method: undefined, paidOn: todayISO(), receipts: [], transactionCode: "" });

/**
 * Dica do codigo do comprovante pela forma escolhida (07/12/2026): deixa claro
 * que e o comprovante da maquininha do proprio espaco ou do Pix recebido.
 */
const TRANSACTION_CODE_HINT: Record<Exclude<PaymentMethod, "cash">, string> = {
  card: "Pago na maquininha do espaço? Copie o NSU ou a autorização do comprovante impresso.",
  pix: "Copie o ID da transação do comprovante do Pix, ou o NSU se foi na maquininha.",
  other: "Se houver comprovante, copie o código impresso nele.",
};

/** O que o diálogo devolve: forma, dia do pagamento e comprovantes. */
export interface PaymentDialogResult {
  method: PaymentMethod;
  paidOn: DateISO;
  /** Comprovantes ja enviados (sobem ao serem escolhidos, antes de confirmar). */
  receipts: FileAttachment[];
  /** Codigo do comprovante (so com `withTransactionCode` e forma diferente de dinheiro). */
  transactionCode?: string;
}

interface PaymentDialogProps {
  open: boolean;
  title: string;
  description: string;
  /** Resumo do que esta sendo pago (aluno/lancamento/professor e valor). */
  summary: ReactNode;
  confirmLabel: string;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Devolvendo a promessa da gravacao, o erro do servidor por campo (forma, data,
   * comprovante) aparece no campo, com foco (doc 07 §2.10); o resto vira aviso.
   */
  onConfirm: (payment: PaymentDialogResult) => void | Promise<unknown>;
  /**
   * Campo "Código do comprovante" (Cobrancas, 07/12/2026): aparece com Pix,
   * Cartao e Outro, nunca com Dinheiro.
   */
  withTransactionCode?: boolean;
  /**
   * Codigo ja usado em outro pagamento? Devolve o texto do aviso (registrar
   * mesmo assim ou voltar) ou `null` quando esta livre.
   */
  checkTransactionCode?: (code: string) => Promise<string | null>;
}

/**
 * Registrar pagamento (RHF + Zod): resumo, forma de pagamento obrigatoria, dia
 * do pagamento (padrao hoje) e comprovantes opcionais (imagem ou PDF). Abre em
 * drawer, como os outros formularios. O proprio drawer e a confirmacao da acao
 * com dinheiro. Usado por Cobrancas, Lancamentos e Professores.
 */
export function PaymentDialog({
  open,
  title,
  description,
  summary,
  confirmLabel,
  isPending,
  onOpenChange,
  onConfirm,
  withTransactionCode = false,
  checkTransactionCode,
}: PaymentDialogProps) {
  useReportDialogSaving(isPending);
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const form = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: defaults(),
  });

  // Cada abertura comeca limpa (forma, data e comprovantes do pagamento anterior somem).
  useEffect(() => {
    if (open) form.reset(defaults());
  }, [open, form]);

  // Sem forma escolhida, salvar mostra o erro no campo (evita baixa por clique acidental).
  const method = useWatch({ control: form.control, name: "method" });
  const showCode = withTransactionCode && method !== undefined && method !== "cash";

  const submit = form.handleSubmit(async (values) => {
    const transactionCode = withTransactionCode && values.method !== "cash" ? values.transactionCode?.trim() || undefined : undefined;
    // Mesmo comprovante lancado duas vezes: avisa, sem impedir (o codigo pode repetir entre maquininhas).
    if (transactionCode && checkTransactionCode) {
      const warning = await checkTransactionCode(transactionCode).catch(() => null);
      if (warning) {
        const ok = await confirm({
          title: "Código já usado em outro pagamento",
          description: warning,
          confirmLabel: "Registrar mesmo assim",
        });
        if (!ok) return;
      }
    }
    try {
      await onConfirm({
        method: values.method,
        paidOn: values.paidOn,
        receipts: uploadedAttachments(values.receipts),
        transactionCode,
      });
    } catch (error) {
      handleFormApiError(error, form, "Não foi possível registrar o pagamento.");
    }
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
          <SheetTitle className="text-lg font-semibold text-foreground">{title}</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">{description}</SheetDescription>
        </SheetHeader>

        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <DialogBody className="space-y-4">
              {summary}
              <PaymentMethodField<PaymentFormValues> name="method" disabled={isPending} />
              <DateField<PaymentFormValues>
                name="paidOn"
                label="Pago em"
                required
                max={todayISO()}
                disabled={isPending}
              />
              {showCode ? (
                <InputText<PaymentFormValues>
                  name="transactionCode"
                  label="Código do comprovante (opcional)"
                  placeholder="Informe o código do comprovante"
                  hint={TRANSACTION_CODE_HINT[method]}
                  disabled={isPending}
                />
              ) : null}
              <FileDropField<PaymentFormValues>
                name="receipts"
                label="Comprovante (opcional)"
                disabled={isPending}
                {...RECEIPT_FILE_RULES}
              />
            </DialogBody>

            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex sm:justify-end">
              {/* SheetClose (e nao onOpenChange direto): passa pelo "Descartar alterações?". */}
              <SheetClose asChild>
                <Button type="button" variant="outline" disabled={isPending}>
                  Cancelar
                </Button>
              </SheetClose>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Registrando..." : confirmLabel}
              </Button>
            </div>
          </form>
        </FormProvider>
        {confirmDialog}
      </SheetContent>
    </Sheet>
  );
}
