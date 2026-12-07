import {
  isFeatureRolledOut,
  resolvePlatformSwitch,
  type FeatureRollout,
  type FeatureRolloutKey,
  type PlatformSwitchKey,
} from "@gestarahub/contracts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";
import { platformPauseMessage } from "@/lib/platform-pause";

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
  newAccounts: platformPauseMessage("online_payments.new_accounts_enabled"),
  charges: platformPauseMessage("online_payments.charges_enabled"),
  // Paginas publicas: quem le e o aluno ou o participante, nao o espaco.
  publicCharge: "O pagamento online está pausado por pouco tempo. Tente de novo em breve ou fale com o espaço.",
  withdrawals: platformPauseMessage("online_payments.withdrawals_enabled"),
  whatsapp: platformPauseMessage("whatsapp.official_sending_enabled"),
  eventSignup: "Inscrições pausadas por pouco tempo. Tente de novo em breve ou fale com o organizador.",
  newSpaces: platformPauseMessage("signup.new_spaces_enabled"),
} as const;
