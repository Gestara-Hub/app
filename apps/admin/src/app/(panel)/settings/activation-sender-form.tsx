"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setActivationSenderAction, type SettingsActionResult } from "./actions";

/** "Quem assina" os e-mails automaticos. Vazio: a equipe. */
export function ActivationSenderForm({ value }: { value: string }) {
  const [state, action, pending] = useActionState<SettingsActionResult | null, FormData>(setActivationSenderAction, null);
  return (
    <form action={action} className="space-y-1.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="senderName"
          defaultValue={value}
          placeholder="Equipe GestaraHub"
          maxLength={40}
          autoComplete="off"
          aria-label="Quem assina"
          className="text-base md:text-sm"
        />
        <Button type="submit" variant="outline" disabled={pending} className="shrink-0">
          {pending ? "Salvando..." : "Salvar"}
        </Button>
      </div>
      {state && !state.ok ? (
        <p className="text-sm text-destructive">{state.error}</p>
      ) : (
        <p className="text-sm text-muted-foreground">Vazio assina Equipe GestaraHub.</p>
      )}
    </form>
  );
}
