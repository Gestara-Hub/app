"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { RequiredMark } from "@/components/form";
import { Button } from "@/components/ui/button";
import { DialogBody } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MoneyOutCodeStep, type MoneyOutCodeStarted } from "@/features/online-payments";
import { toast } from "@/lib/toast";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { startMoneyOutCodeAction, type MoneyOutConfirmation } from "@/services/onlinePayments/actions";
import {
  getSpaceDeletionCheckAction,
  scheduleSpaceDeletionAction,
  type SpaceDeletionCheck,
} from "@/services/settings/spaceDeletionActions";
import { SpaceExportCodeStep, useSpaceExport } from "./space-export-code";

function shortDate(iso?: string): string {
  if (!iso) return "";
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
  } catch {
    return "";
  }
}

/**
 * "Excluir o espaço" (Zona de perigo etapa 3, 14/12/2026, doc product/24 §8.3):
 * o que acontece, o nome do espaco digitado e o codigo. Pedido feito, o espaco
 * fica 30 dias com a exclusao agendada e o dono passa a ver so a tela dela.
 */
function SpaceDeletionBody({ organizationId, onClose }: { organizationId: string; onClose: () => void }) {
  const [check, setCheck] = useState<SpaceDeletionCheck | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState<MoneyOutCodeStarted | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const spaceExport = useSpaceExport();
  const target = { kind: "space_delete" as const, organizationId };

  useEffect(() => {
    let alive = true;
    getSpaceDeletionCheckAction(organizationId)
      .then((result) => alive && setCheck(result))
      .catch(() => alive && setLoadError(true));
    return () => {
      alive = false;
    };
  }, [organizationId]);

  const send = async (confirmation?: MoneyOutConfirmation) => {
    setBusy(true);
    try {
      const res = await scheduleSpaceDeletionAction(organizationId, name, confirmation);
      if (res.success) {
        toast.success("Exclusão agendada.");
        window.location.assign("/dashboard");
        return;
      }
      if (res.codeError) {
        setCodeError(res.error);
        return;
      }
      setStarted(null);
      setError(res.error);
    } catch {
      setError("Não foi possível agendar a exclusão. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  const begin = async () => {
    if (!check) return;
    if (name.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR") !== check.spaceName.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR")) {
      setError("Digite o nome do espaço como está acima.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await startMoneyOutCodeAction(target);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      if (res.required) {
        setCodeError(null);
        setStarted(res);
        return;
      }
    } catch {
      setError("Não foi possível pedir o código. Tente novamente.");
      return;
    } finally {
      setBusy(false);
    }
    await send();
  };

  if (spaceExport.started) return <SpaceExportCodeStep state={spaceExport} />;

  if (started) {
    return (
      <MoneyOutCodeStep
        target={target}
        started={started}
        what="a exclusão do espaço"
        confirmLabel="Excluir espaço"
        pendingLabel="Agendando..."
        pending={busy}
        error={codeError}
        onConfirm={(confirmation) => void send(confirmation)}
        onBack={() => {
          setStarted(null);
          setCodeError(null);
        }}
      />
    );
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        void begin();
      }}
    >
      <DialogBody className="space-y-4">
        {!check && !loadError ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Conferindo...
          </p>
        ) : loadError || !check ? (
          <p className="text-sm text-destructive">Não foi possível conferir agora. Feche e tente de novo.</p>
        ) : (
          <>
            {check.blockedReason ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <p className="min-w-0 break-words">{check.blockedReason}</p>
              </div>
            ) : null}
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>A equipe perde o acesso agora.</li>
              <li>Mensalidades, envios automáticos e links de pagamento param.</li>
              {check.paidPlan ? (
                <li>
                  O plano {check.paidPlan.label} não renova
                  {check.paidPlan.renewsOn ? `. Vale até ${shortDate(check.paidPlan.renewsOn)}` : ""}, sem reembolso.
                </li>
              ) : null}
              <li>Até {shortDate(check.purgeAfter)}, dá para desfazer.</li>
              <li className="font-medium text-foreground">Depois, os dados do espaço são apagados.</li>
            </ul>
            <Button type="button" variant="outline" className="w-full" disabled={busy || spaceExport.busy} onClick={() => void spaceExport.begin()}>
              <Download className="size-4" />
              {spaceExport.busy ? "Pedindo o código..." : "Baixar os dados antes"}
            </Button>
            {spaceExport.error ? (
              <p role="alert" className="text-sm text-destructive">
                {spaceExport.error}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="space-delete-name">
                <span>
                  Digite o nome do espaço: {check.spaceName}
                  <RequiredMark />
                </span>
              </Label>
              <Input
                id="space-delete-name"
                value={name}
                autoComplete="off"
                disabled={busy || Boolean(check.blockedReason)}
                aria-invalid={Boolean(error)}
                onChange={(event) => setName(event.target.value)}
                className="text-base md:text-sm"
              />
            </div>
          </>
        )}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </DialogBody>
      <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" variant="destructive" disabled={busy || spaceExport.busy || !check || Boolean(check.blockedReason)}>
          {busy ? "Conferindo..." : "Excluir espaço"}
        </Button>
      </div>
    </form>
  );
}

export function SpaceDeletionDrawer({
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
          <SheetTitle className="text-lg font-semibold text-foreground">Excluir o espaço</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">Você tem 30 dias para desfazer.</SheetDescription>
        </SheetHeader>
        {present ? <SpaceDeletionBody organizationId={organizationId} onClose={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}
