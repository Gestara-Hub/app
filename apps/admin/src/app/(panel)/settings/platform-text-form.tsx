"use client";

import { useActionState } from "react";
import type { PlatformTextKey } from "@gestarahub/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setPlatformTextAction, type SettingsActionResult } from "./actions";

/** Um texto da plataforma editavel (10/12/2026). Vazio volta ao padrao. */
export function PlatformTextForm({
  textKey,
  label,
  value,
  defaultValue,
  inputMode,
}: {
  textKey: PlatformTextKey;
  label: string;
  value: string;
  defaultValue: string;
  inputMode?: "email" | "url" | "numeric";
}) {
  const [state, action, pending] = useActionState<SettingsActionResult | null, FormData>(setPlatformTextAction, null);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="key" value={textKey} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="value"
          defaultValue={value}
          placeholder={defaultValue}
          aria-label={label}
          inputMode={inputMode}
          className="text-base md:text-sm"
        />
        <Button type="submit" variant="outline" disabled={pending} className="shrink-0">
          {pending ? "Salvando..." : "Salvar"}
        </Button>
      </div>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok ? <p className="text-sm text-muted-foreground">Salvo. Vale nas telas em até 5 minutos.</p> : null}
    </form>
  );
}
