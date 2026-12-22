"use client";

import { useQuery } from "@tanstack/react-query";
import { PLATFORM_TEXTS, type PlatformTexts } from "@gestarahub/contracts";
import { isSupabaseOrganization } from "@/lib/session";
import { getPlatformTextsAction } from "@/services/server/platformSwitchesActions";
import { queryKeys } from "@/lib/queryKeys";

const DEFAULTS = Object.fromEntries(PLATFORM_TEXTS.map((t) => [t.key, t.defaultValue])) as PlatformTexts;

/**
 * Textos da plataforma do painel admin (10/12/2026). Enquanto carrega, na
 * demonstracao ou sem ler o banco, os padroes do codigo.
 */
export function usePlatformTexts(organizationId: string | undefined): PlatformTexts {
  const real = Boolean(organizationId && isSupabaseOrganization(organizationId));
  const { data } = useQuery({
    queryKey: queryKeys.platform.texts,
    queryFn: () => getPlatformTextsAction(),
    enabled: real,
    staleTime: 5 * 60_000,
  });
  return real && data ? data : DEFAULTS;
}
