"use client";

import { useState, useTransition } from "react";
import { CalendarX2, Download, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/actions";
import { toast } from "@/lib/toast";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cancelSpaceDeletionAction } from "@/services/settings/spaceDeletionActions";
import { SpaceExportCodeStep, useSpaceExport } from "./space-export-code";

function longDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
  } catch {
    return "";
  }
}

/**
 * O que o dono ve com a exclusao do espaco agendada (Zona de perigo, doc
 * product/24 §8.3): so desfazer, baixar os dados ou sair. Nada mais do espaco abre.
 */
export function SpaceDeletionScheduledScreen({ spaceName, purgeAfter }: { spaceName: string; purgeAfter: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const spaceExport = useSpaceExport();

  const undo = () => {
    setError(null);
    startTransition(async () => {
      const res = await cancelSpaceDeletionAction();
      if (!res.success) {
        setError(res.error);
        return;
      }
      toast.success("Exclusão desfeita. O espaço voltou ao normal.");
      window.location.assign("/dashboard");
    });
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md space-y-5 rounded-xl border bg-card p-6 shadow-sm">
        <div className="flex size-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
          <CalendarX2 className="size-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold text-foreground">Exclusão agendada</h1>
          <p className="break-words text-sm text-muted-foreground">
            {spaceName ? <span className="font-medium text-foreground">{spaceName}</span> : "O espaço"} será excluído a partir de{" "}
            {longDate(purgeAfter)}.
          </p>
        </div>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>A equipe não entra no espaço.</li>
          <li>Envios automáticos e links de pagamento estão parados.</li>
          <li>Até a data, dá para desfazer.</li>
        </ul>
        {error || spaceExport.error ? (
          <p role="alert" className="text-sm text-destructive">
            {error ?? spaceExport.error}
          </p>
        ) : null}
        <div className="flex flex-col gap-2">
          <Button type="button" disabled={pending} onClick={undo}>
            {pending ? "Desfazendo..." : "Desfazer exclusão"}
          </Button>
          <Button type="button" variant="outline" disabled={spaceExport.busy} onClick={() => void spaceExport.begin()}>
            <Download className="size-4" />
            {spaceExport.busy ? "Pedindo o código..." : "Baixar dados"}
          </Button>
          <form action={signOut}>
            <Button type="submit" variant="ghost" className="w-full">
              <LogOut className="size-4" />
              Sair
            </Button>
          </form>
        </div>
      </div>
      <Sheet open={Boolean(spaceExport.started)} onOpenChange={(open) => (open ? undefined : spaceExport.cancel())}>
        <SheetContent
          side="right"
          className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
            <SheetTitle className="text-lg font-semibold text-foreground">Baixar dados</SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground">Um arquivo com os dados do espaço.</SheetDescription>
          </SheetHeader>
          <SpaceExportCodeStep state={spaceExport} />
        </SheetContent>
      </Sheet>
    </main>
  );
}
