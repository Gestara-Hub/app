"use server";

import { PLATFORM_SWITCHES, type PlatformSwitchKey } from "@gestarahub/contracts";
import { withErrorScope } from "@/lib/log";
import { platformSwitchOn } from "./platformSwitches";
import { requireTenant } from "./tenant";

/**
 * Pausas da plataforma ligadas agora (07/12/2026): as telas mostram o aviso no
 * topo do que parou. So os nomes, nada de segredo; pede a sessao.
 */
export async function getPausedPlatformSwitchesAction(): Promise<PlatformSwitchKey[]> {
  return withErrorScope(async () => {
    await requireTenant();
    const states = await Promise.all(PLATFORM_SWITCHES.map(async (s) => [s.key, await platformSwitchOn(s.key)] as const));
    return states.filter(([, on]) => !on).map(([key]) => key);
  });
}
