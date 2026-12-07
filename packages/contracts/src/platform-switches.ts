/**
 * Interruptores da plataforma (07/12/2026, doc technical/26 "Configurações da
 * plataforma"). O dono da plataforma liga e desliga no painel admin, sem novo
 * deploy; o app le com cache curto. Ficam em `platform.settings` como booleano.
 * Nunca guardar segredo ali: a leitura do app devolve todos os booleanos.
 */
export type PlatformSwitchKey =
  | "online_payments.new_accounts_enabled"
  | "online_payments.charges_enabled"
  | "online_payments.withdrawals_enabled"
  | "whatsapp.official_sending_enabled"
  | "events.public_signup_enabled"
  | "signup.new_spaces_enabled";

export interface PlatformSwitchSpec {
  key: PlatformSwitchKey;
  /** Sem a linha no banco. */
  defaultValue: boolean;
  /**
   * Sem conseguir ler o banco. `false` para o que custa dinheiro ou move
   * dinheiro (abrir subconta, sacar); `true` para o resto, que ja falharia sem banco.
   */
  valueWhenUnreadable: boolean;
}

export const PLATFORM_SWITCHES: readonly PlatformSwitchSpec[] = [
  { key: "online_payments.new_accounts_enabled", defaultValue: true, valueWhenUnreadable: false },
  { key: "online_payments.charges_enabled", defaultValue: true, valueWhenUnreadable: true },
  { key: "online_payments.withdrawals_enabled", defaultValue: true, valueWhenUnreadable: false },
  { key: "whatsapp.official_sending_enabled", defaultValue: true, valueWhenUnreadable: true },
  { key: "events.public_signup_enabled", defaultValue: true, valueWhenUnreadable: true },
  { key: "signup.new_spaces_enabled", defaultValue: true, valueWhenUnreadable: true },
];

/**
 * Liberacao por espaco: novidade grande ligada primeiro em espacos piloto.
 * `off` ninguem, `pilot` so os espacos da lista, `all` todos.
 */
export type FeatureRolloutKey = "student_area";
export type FeatureRolloutMode = "off" | "pilot" | "all";

export interface FeatureRollout {
  mode: FeatureRolloutMode;
  organizationIds: string[];
}

export const FEATURE_ROLLOUT_KEYS: readonly FeatureRolloutKey[] = ["student_area"];

export function isFeatureRolledOut(rollout: FeatureRollout | undefined, organizationId: string | null | undefined): boolean {
  if (!rollout || rollout.mode === "off") return false;
  if (rollout.mode === "all") return true;
  return Boolean(organizationId) && rollout.organizationIds.includes(organizationId as string);
}

/** Valor do interruptor a partir do que o banco devolveu (`null`: banco ilegivel). */
export function resolvePlatformSwitch(key: PlatformSwitchKey, stored: Record<string, unknown> | null): boolean {
  const spec = PLATFORM_SWITCHES.find((s) => s.key === key);
  if (!spec) return false;
  if (!stored) return spec.valueWhenUnreadable;
  const value = stored[key];
  return typeof value === "boolean" ? value : spec.defaultValue;
}
