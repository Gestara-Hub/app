"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { RequiredMark } from "@/components/form";
import { Button } from "@/components/ui/button";
import { DialogBody } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { getLeaveSpaceInfoAction, leaveSpaceAction, type LeaveSpaceInfo } from "@/services/users/leaveSpaceActions";

const CONFIRM_WORD = "REMOVER";

/**
 * "Remover meu acesso", no fim de Seguranca (Zona de perigo etapa 2,
 * 14/12/2026, doc product/24 §8.2): a pessoa tira o proprio acesso. Sem outro
 * espaco, o login e excluido. O unico dono nao ve a opcao (15/12/2026).
 */
function LeaveSpaceForm({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<LeaveSpaceInfo | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    getLeaveSpaceInfoAction()
      .then((result) => alive && setInfo(result))
      .catch(() => alive && setLoadError(true));
    return () => {
      alive = false;
    };
  }, []);

  const submit = () => {
    if (word.trim().toUpperCase() !== CONFIRM_WORD) {
      setError(`Digite ${CONFIRM_WORD} para confirmar.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await leaveSpaceAction(word);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      window.location.assign(`/login?saiu=${res.loginDeleted ? "conta" : "espaco"}`);
    });
  };

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogBody className="space-y-4">
        {!info && !loadError ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando...
          </p>
        ) : loadError || !info ? (
          <p className="text-sm text-destructive">Não foi possível carregar agora. Feche e tente de novo.</p>
        ) : info.blockedReason ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p className="min-w-0 break-words">{info.blockedReason}</p>
          </div>
        ) : (
          <>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>Você perde o acesso a {info.spaceName} agora.</li>
              <li>O que você registrou continua no espaço.</li>
              <li>O responsável pelo espaço recebe um aviso.</li>
              {info.hasOtherSpaces ? (
                <li>Seu login continua nos outros espaços.</li>
              ) : (
                <li className="font-medium text-foreground">Seu login do GestaraHub é excluído.</li>
              )}
              <li>Para voltar, só com um convite novo.</li>
            </ul>
            <div className="space-y-1.5">
              <Label htmlFor="leave-confirm">
                <span>
                  Digite REMOVER para confirmar
                  <RequiredMark />
                </span>
              </Label>
              <Input
                id="leave-confirm"
                value={word}
                autoComplete="off"
                autoCapitalize="characters"
                disabled={pending}
                aria-invalid={Boolean(error)}
                onChange={(event) => setWord(event.target.value)}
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
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" variant="destructive" disabled={pending || !info || Boolean(info.blockedReason)}>
          {pending ? "Removendo..." : "Remover acesso"}
        </Button>
      </div>
    </form>
  );
}

export function LeaveSpaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const present = useDialogPresence(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
          <SheetTitle className="text-lg font-semibold text-foreground">Remover meu acesso</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">Você deixa de entrar neste espaço.</SheetDescription>
        </SheetHeader>
        {present ? <LeaveSpaceForm onClose={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}
