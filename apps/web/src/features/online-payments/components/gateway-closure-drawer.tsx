"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { formatCents } from "@gestarahub/core/format";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { Button } from "@/components/ui/button";
import { DialogBody } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/lib/toast";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { startMoneyOutCodeAction, type MoneyOutConfirmation } from "@/services/onlinePayments/actions";
import { useGatewayClosureCheck, useRequestGatewayClosure } from "../hooks/use-online-payments";
import { MoneyOutCodeStep, type MoneyOutCodeStarted } from "./money-out-code-step";

/**
 * "Encerrar conta de recebimento" (Zona de perigo, 14/12/2026, doc product/24
 * §8.1). Mostra o saldo e o que trava, confirma com o codigo do saque e pede o
 * encerramento: as cobrancas online em aberto sao canceladas e a cobranca
 * online desliga na hora; a equipe do GestaraHub encerra no Asaas.
 */
function GatewayClosureBody({ organizationId, onDone }: { organizationId: string; onDone: () => void }) {
  const checkQuery = useGatewayClosureCheck();
  const request = useRequestGatewayClosure();
  const [started, setStarted] = useState<MoneyOutCodeStarted | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const check = checkQuery.data;
  const target = { kind: "account_close" as const, organizationId };

  const send = async (confirmation?: MoneyOutConfirmation) => {
    try {
      const res = await request.mutateAsync(confirmation);
      if (res.codeError) {
        setCodeError(res.error ?? "Código inválido.");
        return;
      }
      if (!res.success) {
        toast.error(res.error ?? "Não foi possível pedir o encerramento.");
        setStarted(null);
        void checkQuery.refetch();
        return;
      }
      toast.success("Encerramento pedido. A cobrança online foi desligada.");
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error, "Não foi possível pedir o encerramento."));
    }
  };

  const begin = async () => {
    setStarting(true);
    try {
      const res = await startMoneyOutCodeAction(target);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      if (res.required) {
        setCodeError(null);
        setStarted(res);
        return;
      }
    } catch {
      toast.error("Não foi possível pedir o código. Tente novamente.");
      return;
    } finally {
      setStarting(false);
    }
    await send();
  };

  if (started) {
    return (
      <MoneyOutCodeStep
        target={target}
        started={started}
        what="o encerramento da conta de recebimento"
        confirmLabel="Pedir encerramento"
        pendingLabel="Pedindo..."
        pending={request.isPending}
        error={codeError}
        onConfirm={(confirmation) => void send(confirmation)}
        onBack={() => {
          setStarted(null);
          setCodeError(null);
        }}
      />
    );
  }

  const busy = starting || request.isPending;
  const blocked = !check || Boolean(check.blockedReason);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <DialogBody className="space-y-4">
        {checkQuery.isPending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Conferindo o saldo...
          </p>
        ) : checkQuery.isError || !check ? (
          <p className="text-sm text-destructive">Não foi possível conferir agora. Feche e tente de novo.</p>
        ) : (
          <>
            <dl className="divide-y rounded-lg border text-sm">
              <div className="flex items-center justify-between gap-3 p-3">
                <dt className="text-muted-foreground">Saldo disponível</dt>
                <dd className="font-medium">{check.balanceCents === null ? "Sem resposta" : formatCents(check.balanceCents)}</dd>
              </div>
              {check.awaitingReleaseCents > 0 ? (
                <div className="flex items-center justify-between gap-3 p-3">
                  <dt className="text-muted-foreground">A liberar</dt>
                  <dd className="font-medium">{formatCents(check.awaitingReleaseCents)}</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 p-3">
                <dt className="text-muted-foreground">Cobranças online em aberto</dt>
                <dd className="font-medium">{check.openOnlineCount}</dd>
              </div>
            </dl>
            {check.blockedReason ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="break-words">{check.blockedReason}</p>
                  {check.balanceCents !== null && check.balanceCents > 0 ? (
                    <Link href="/online-payments" className="font-medium underline">
                      Ir para Recebimentos online
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>A cobrança online desliga agora.</li>
              {check.openOnlineCount > 0 ? <li>As cobranças online em aberto são canceladas.</li> : null}
              <li>A equipe do GestaraHub encerra a conta no Asaas.</li>
              <li>Até lá, dá para desistir.</li>
              <li>Cobranças e pagamentos já feitos continuam no histórico.</li>
            </ul>
          </>
        )}
      </DialogBody>
      <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={onDone}>
          Cancelar
        </Button>
        <Button type="button" variant="destructive" disabled={busy || blocked} onClick={() => void begin()}>
          {busy ? "Pedindo..." : "Pedir encerramento"}
        </Button>
      </div>
    </div>
  );
}

export function GatewayClosureDrawer({
  open,
  onOpenChange,
  organizationId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
}) {
  const present = useDialogPresence(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
          <SheetTitle className="text-lg font-semibold text-foreground">Encerrar conta de recebimento</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">Para parar de receber pelo Asaas.</SheetDescription>
        </SheetHeader>
        {present ? <GatewayClosureBody organizationId={organizationId} onDone={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}
