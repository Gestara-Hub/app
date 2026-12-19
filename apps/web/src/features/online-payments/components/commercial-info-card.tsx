"use client";

import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CalendarClock, ShieldAlert } from "lucide-react";
import type { CommercialInfoExpiration } from "@gestarahub/contracts";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { formatPhone } from "@gestarahub/core/format";
import { InputCurrency } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DialogBody, useReportDialogSaving } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { commercialInfoCopy } from "@/lib/account-notice-copy";
import { toast } from "@/lib/toast";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { cn } from "@/lib/utils";
import { useCommercialInfo, useConfirmCommercialInfo } from "../hooks/use-online-payments";

/**
 * Confirmacao anual dos dados da conta de recebimento (19/12/2026, doc
 * product/19 "Análise da conta no Asaas"). O parceiro pede todo ano; vencida, o
 * Pix e o link param. O dono confere e confirma aqui; os outros veem o aviso.
 */
export function CommercialInfoCard({ expiration, isOwner }: { expiration: CommercialInfoExpiration; isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const copy = commercialInfoCopy(expiration);
  const Icon = expiration.expired ? ShieldAlert : CalendarClock;
  return (
    <Card className={cn(expiration.expired ? "border-destructive/40" : "border-amber-500/40")} data-testid="commercial-info-notice">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle className={cn("flex items-center gap-2", expiration.expired ? "text-destructive" : "text-amber-700 dark:text-amber-400")}>
            <Icon className="size-5 shrink-0" aria-hidden />
            {copy.title}
          </CardTitle>
          <CardDescription>
            {copy.text}
            {isOwner ? null : " Só o dono do espaço confirma."}
          </CardDescription>
        </div>
        {isOwner ? (
          <Button variant={expiration.expired ? "default" : "outline"} className="shrink-0" onClick={() => setOpen(true)}>
            {copy.action}
          </Button>
        ) : null}
      </CardHeader>
      {isOwner ? <ConfirmDrawer open={open} onOpenChange={setOpen} /> : null}
    </Card>
  );
}

const schema = z.object({
  incomeValueCents: z.number().int().min(100, "Informe o faturamento mensal aproximado."),
});
type FormValues = z.infer<typeof schema>;

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-foreground">{value || "Não informado"}</dd>
    </div>
  );
}

function ConfirmForm({ onClose }: { onClose: () => void }) {
  const info = useCommercialInfo(true);
  const confirm = useConfirmCommercialInfo();
  useReportDialogSaving(confirm.isPending);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { incomeValueCents: 0 } });
  const { reset } = form;
  const loadedIncome = info.data?.incomeValueCents;
  useEffect(() => {
    if (loadedIncome !== undefined) reset({ incomeValueCents: loadedIncome });
  }, [loadedIncome, reset]);

  const submit = form.handleSubmit(async (values) => {
    try {
      const status = await confirm.mutateAsync(values.incomeValueCents);
      toast.success(
        status === "pending"
          ? "Dados enviados. O parceiro de pagamentos vai conferir."
          : "Dados confirmados. O Pix e o link de pagamento seguem funcionando.",
      );
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, "Não foi possível confirmar os dados."));
    }
  });

  return (
    <>
      <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
        <SheetTitle className="text-lg font-semibold text-foreground">Confirmar dados da conta</SheetTitle>
        <SheetDescription className="text-sm text-muted-foreground">
          O parceiro de pagamentos pede todo ano.
        </SheetDescription>
      </SheetHeader>
      <FormProvider {...form}>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody className="space-y-4">
            {info.isPending ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-2/3" />
              </div>
            ) : info.isError ? (
              <div className="space-y-3">
                <p role="alert" className="text-sm text-destructive">
                  {getErrorMessage(info.error, "Não foi possível ler os dados no parceiro.")}
                </p>
                <Button type="button" variant="outline" onClick={() => void info.refetch()}>
                  Tentar de novo
                </Button>
              </div>
            ) : (
              <>
                <dl className="space-y-3 rounded-lg border border-border/60 p-4">
                  <Row label="Titular" value={info.data.name} />
                  <Row label="E-mail" value={info.data.email} />
                  <Row label="Telefone" value={info.data.phone ? formatPhone(info.data.phone) : undefined} />
                  <Row label="Endereço" value={info.data.address} />
                </dl>
                <p className="text-sm text-muted-foreground">
                  Telefone e endereço vêm de Configurações. Para mudar, altere lá antes de confirmar.
                </p>
                <InputCurrency<FormValues>
                  name="incomeValueCents"
                  label="Faturamento mensal"
                  hint="Valor aproximado. Atualize se mudou."
                  required
                  disabled={confirm.isPending}
                />
              </>
            )}
          </DialogBody>
          <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex sm:justify-end">
            <SheetClose asChild>
              <Button type="button" variant="outline" disabled={confirm.isPending}>
                Cancelar
              </Button>
            </SheetClose>
            <Button type="submit" disabled={confirm.isPending || !info.data}>
              {confirm.isPending ? "Salvando..." : "Confirmar"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </>
  );
}

function ConfirmDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const present = useDialogPresence(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        {present ? <ConfirmForm onClose={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}
