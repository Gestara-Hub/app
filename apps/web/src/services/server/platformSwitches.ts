import {
  isFeatureRolledOut,
  resolvePlatformSwitch,
  type FeatureRollout,
  type FeatureRolloutKey,
  type PlatformSwitchKey,
} from "@gestarahub/contracts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";

/**
 * Configuracoes da plataforma (07/12/2026, doc technical/26): interruptores de
 * emergencia e liberacao por espaco, gravados no painel admin. Uma leitura
 * (`public.platform_switches()`) guardada por 30 s em cada instancia: a troca
 * no painel vale em ate meio minuto, sem deploy.
 */
interface Snapshot {
  switches: Record<string, unknown>;
  rollouts: Record<string, FeatureRollout>;
}

const CACHE_MS = 30_000;
let cached: { at: number; value: Snapshot | null } | null = null;

async function snapshot(): Promise<Snapshot | null> {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  let value: Snapshot | null = null;
  // Sem banco configurado (testes de servico, demonstracao): valores de quando nao da para ler.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { data, error } = await createSupabaseAdminClient().rpc("platform_switches");
    if (error) throw error;
    const raw = (data ?? {}) as Partial<Snapshot>;
    value = { switches: raw.switches ?? {}, rollouts: raw.rollouts ?? {} };
  } catch (err) {
    logError("[platformSwitches] Configurações da plataforma não lidas:", err);
  }
  // Falha tambem fica guardada (menos tempo), para nao martelar o banco.
  cached = { at: value ? now : now - CACHE_MS + 5_000, value };
  return value;
}

/** Interruptor ligado? Sem conseguir ler, vale o `valueWhenUnreadable` do catalogo. */
export async function platformSwitchOn(key: PlatformSwitchKey): Promise<boolean> {
  const snap = await snapshot();
  return resolvePlatformSwitch(key, snap ? snap.switches : null);
}

/** Novidade liberada para este espaco? Sem conseguir ler, nao. */
export async function featureEnabledFor(feature: FeatureRolloutKey, organizationId: string | null | undefined): Promise<boolean> {
  const snap = await snapshot();
  return isFeatureRolledOut(snap?.rollouts[feature], organizationId);
}

/** Testes: esquece a leitura guardada. */
export function resetPlatformSwitchesCache(): void {
  cached = null;
}

/** Mensagens de quando um interruptor esta desligado (mesmas no servidor e na tela). */
export const SWITCH_OFF_MESSAGE = {
  newAccounts: "Ativação pausada por enquanto. Volte em breve.",
  charges: "Pagamento online indisponível no momento. Registre o pagamento à mão.",
  publicCharge: "Pagamento online indisponível no momento. Fale com o espaço.",
  withdrawals: "Saques e estornos pausados por enquanto. Tente mais tarde.",
  whatsapp: "Envio pelo WhatsApp oficial pausado por enquanto.",
  eventSignup: "Inscrições pelo link pausadas por enquanto. Fale com o organizador.",
  newSpaces: "Novos cadastros pausados por enquanto. Volte em breve.",
} as const;
