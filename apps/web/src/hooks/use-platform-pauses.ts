"use client";

import { useQuery } from "@tanstack/react-query";
import type { PlatformSwitchKey } from "@gestarahub/contracts";
import { isSupabaseOrganization } from "@/lib/session";
import { getPausedPlatformSwitchesAction } from "@/services/server/platformSwitchesActions";
import { queryKeys } from "@/lib/queryKeys";

/**
 * Pausa da plataforma ligada (07/12/2026): `true` mostra o aviso e trava o botao.
 * Rele a cada minuto e ao voltar para a aba, para o aviso sair sozinho quando
 * a pausa acabar. Demonstracao: nunca pausada.
 */
export function usePlatformPaused(key: PlatformSwitchKey, organizationId: string | undefined): boolean {
  const real = Boolean(organizationId && isSupabaseOrganization(organizationId));
  const { data } = useQuery({
    queryKey: queryKeys.platform.paused,
    queryFn: () => getPausedPlatformSwitchesAction(),
    enabled: real,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  return real && Boolean(data?.includes(key));
}
