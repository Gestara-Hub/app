"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setSupportParamAction, type SettingsActionResult } from "./actions";

/** Um parametro do suporte (19/12/2026): numero, valor em reais ou e-mail. */
export function SupportParamForm({
  paramKey,
  label,
  value,
  kind,
}: {
  paramKey: string;
  label: string;
  /** Ja no formato da tela (reais com virgula, numero ou e-mail). */
  value: string;
  kind: "int" | "money" | "email";
}) {
  const [state, action, pending] = useActionState<SettingsActionResult | null, FormData>(setSupportParamAction, null);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="key" value={paramKey} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="value"
          defaultValue={value}
          aria-label={label}
          inputMode={kind === "email" ? "email" : kind === "money" ? "decimal" : "numeric"}
          className="text-base md:text-sm sm:max-w-xs"
        />
        <Button type="submit" variant="outline" disabled={pending} className="shrink-0">
          {pending ? "Salvando..." : "Salvar"}
        </Button>
      </div>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok ? <p className="text-sm text-muted-foreground">Salvo. Vale a partir da próxima conversa.</p> : null}
    </form>
  );
}
