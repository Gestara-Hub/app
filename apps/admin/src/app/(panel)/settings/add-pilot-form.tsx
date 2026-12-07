"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addPilotSpaceAction, type SettingsActionResult } from "./actions";

/** Espaco novo no piloto: id ou nome (so um espaco com o nome). */
export function AddPilotForm({ feature }: { feature: string }) {
  const [state, action, pending] = useActionState<SettingsActionResult | null, FormData>(addPilotSpaceAction, null);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="feature" value={feature} />
      <div className="flex gap-2">
        <Input name="space" placeholder="Id ou nome do espaço" aria-label="Id ou nome do espaço" className="text-base md:text-sm" required />
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Adicionando..." : "Adicionar"}
        </Button>
      </div>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  );
}
