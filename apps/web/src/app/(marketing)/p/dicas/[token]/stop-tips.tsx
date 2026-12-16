"use client";

import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { stopTipsAction } from "./actions";

export function StopTips({ token }: { token: string }) {
  const [result, setResult] = useState<{ ok: boolean; message?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  if (result?.ok) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-foreground">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
        <p>Pronto. Você não recebe mais estas dicas.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <Button className="w-full" disabled={pending} onClick={() => startTransition(async () => setResult(await stopTipsAction(token)))}>
        {pending ? "Salvando..." : "Não quero receber"}
      </Button>
      {result?.message ? (
        <p role="alert" className="text-sm text-destructive">
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
