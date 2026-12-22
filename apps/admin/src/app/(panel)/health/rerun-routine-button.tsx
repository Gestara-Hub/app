"use client";

import { useTransition } from "react";
import { RotateCw } from "lucide-react";
import { toast } from "sonner";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { rerunRoutineAction } from "./actions";

/** "Rodar de novo" de uma rotina (Saude > Rotinas), com confirmacao. So o proprietario ve. */
export function RerunRoutineButton({ job, label }: { job: string; label: string }) {
  const [pending, startTransition] = useTransition();
  const { confirm, dialog } = useConfirmAction();
  const run = async () => {
    const ok = await confirm({
      title: "Rodar a rotina de novo?",
      description: `${label}. Roda para todos os espaços agora; o que já foi feito hoje não se repete.`,
      confirmLabel: "Rodar agora",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await rerunRoutineAction(job);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });
  };
  return (
    <>
      <Button type="button" variant="outline" onClick={() => void run()} disabled={pending} aria-label={`Rodar de novo: ${label}`}>
        <RotateCw className="size-4" />
        {pending ? "Pedindo..." : "Rodar de novo"}
      </Button>
      {dialog}
    </>
  );
}
