"use client";

import { useActionState } from "react";
import type { PlatformLinkKey } from "@gestarahub/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setPlatformLinkAction, type SettingsActionResult } from "./actions";

/** Um link da Meta editavel (10/12/2026). Vazio volta ao padrao. */
export function PlatformLinkForm({
  linkKey,
  label,
  url,
  defaultUrl,
}: {
  linkKey: PlatformLinkKey;
  label: string;
  url: string;
  defaultUrl: string;
}) {
  const [state, action, pending] = useActionState<SettingsActionResult | null, FormData>(setPlatformLinkAction, null);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="key" value={linkKey} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="url"
          defaultValue={url}
          placeholder={defaultUrl}
          aria-label={label}
          className="font-mono text-base md:text-sm"
        />
        <Button type="submit" variant="outline" disabled={pending} className="shrink-0">
          {pending ? "Salvando..." : "Salvar"}
        </Button>
      </div>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok ? <p className="text-sm text-muted-foreground">Salvo. Vale na próxima consulta de cada espaço.</p> : null}
    </form>
  );
}
