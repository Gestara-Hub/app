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

/**
 * Links de telas de terceiros editaveis no painel admin (Configuracoes > Links,
 * 10/12/2026): a Meta muda as telas, e trocar o link nao pede deploy. Cada link
 * fica em platform.settings (chave terminada em `_url`, texto) e o app le pela
 * `platform_switches()`. `{waba_id}` e `{business_id}` viram os ids de cada espaco.
 */
export type PlatformLinkKey =
  | "whatsapp.meta_billing_url"
  | "whatsapp.meta_billing_hub_url"
  | "whatsapp.meta_verification_url"
  | "whatsapp.meta_templates_url";

/** Modelos da conta no WhatsApp Manager, sem a conta (antes da consulta a Meta). */
export const META_TEMPLATES_URL = "https://business.facebook.com/wa/manage/message-templates/";

export type PlatformLinkPlaceholder = "{waba_id}" | "{business_id}";

export interface PlatformLinkDef {
  key: PlatformLinkKey;
  /** Nome no painel. */
  label: string;
  /** Onde o link aparece para o cliente. */
  usedIn: string;
  defaultUrl: string;
  /** Id do espaco que entra no link; sem ele, abre `fallbackUrl`. */
  placeholder?: PlatformLinkPlaceholder;
  fallbackUrl?: string;
}

/** Central de cobranca da Meta: antes de conectar ou sem o id da conta. */
export const META_BILLING_HUB_URL = "https://business.facebook.com/billing_hub/";
/** Central de seguranca do portfolio (verificacao da empresa), sem portfolio escolhido. */
export const META_SECURITY_CENTER_URL = "https://business.facebook.com/settings/security-center";

export const PLATFORM_LINKS: readonly PlatformLinkDef[] = [
  {
    key: "whatsapp.meta_billing_url",
    label: "Pagamento do WhatsApp",
    usedIn: '"Cadastrar pagamento na Meta" (Comunicação > Conexão e avisos de bloqueio).',
    defaultUrl: "https://business.facebook.com/billing_hub/payment_settings/?asset_id={waba_id}",
    placeholder: "{waba_id}",
    fallbackUrl: META_BILLING_HUB_URL,
  },
  {
    key: "whatsapp.meta_billing_hub_url",
    label: "Faturamento na Meta",
    usedIn: '"Ver faturamento na Meta", com o pagamento em dia (Comunicação > Conexão).',
    // Comeca igual ao de pagamento (o unico testado, 10/12/2026); troque no painel se a Meta tiver tela melhor.
    defaultUrl: "https://business.facebook.com/billing_hub/payment_settings/?asset_id={waba_id}",
    placeholder: "{waba_id}",
    fallbackUrl: META_BILLING_HUB_URL,
  },
  {
    key: "whatsapp.meta_verification_url",
    label: "Verificação da empresa",
    usedIn: '"Fazer a verificação na Meta", quando a Meta limita a conta por falta de verificação (código 141010).',
    defaultUrl: `${META_SECURITY_CENTER_URL}?business_id={business_id}`,
    placeholder: "{business_id}",
    fallbackUrl: META_SECURITY_CENTER_URL,
  },
  {
    key: "whatsapp.meta_templates_url",
    label: "Modelos de mensagem",
    usedIn: '"Ver na Meta" do aviso de modelos em análise (Comunicação > Mensagens), com a situação de cada modelo na hora.',
    defaultUrl: `${META_TEMPLATES_URL}?waba_id={waba_id}`,
    placeholder: "{waba_id}",
    fallbackUrl: META_TEMPLATES_URL,
  },
];

export function platformLinkDef(key: PlatformLinkKey): PlatformLinkDef {
  return PLATFORM_LINKS.find((l) => l.key === key)!;
}

/** Link aceito: https num endereco da Meta (`facebook.com`), sem espacos. */
export function isValidPlatformLink(url: string): boolean {
  if (!url || /\s/.test(url)) return false;
  try {
    const parsed = new URL(url.replace(/\{(waba_id|business_id)\}/g, "0"));
    return parsed.protocol === "https:" && (parsed.hostname === "facebook.com" || parsed.hostname.endsWith(".facebook.com"));
  } catch {
    return false;
  }
}

/**
 * Link de um espaco: o guardado (ou o padrao, se invalido) com o id do espaco;
 * sem o id (ou id que nao e numero), o link sem id.
 */
export function platformLinkFor(
  key: PlatformLinkKey,
  stored: string | null | undefined,
  ids: Partial<Record<"waba_id" | "business_id", string | null | undefined>> = {},
): string {
  const def = platformLinkDef(key);
  const url = stored && isValidPlatformLink(stored) ? stored : def.defaultUrl;
  if (!def.placeholder || !url.includes(def.placeholder)) return url;
  const id = ids[def.placeholder.slice(1, -1) as "waba_id" | "business_id"];
  if (!id || !/^\d+$/.test(id)) return def.fallbackUrl ?? url.replace(def.placeholder, "");
  return url.replace(def.placeholder, id);
}

// Nomes de antes (10/12/2026, primeiro link): seguem valendo.
export const META_BILLING_URL_KEY: PlatformLinkKey = "whatsapp.meta_billing_url";
export const META_BILLING_URL_PLACEHOLDER = "{waba_id}";
export const DEFAULT_META_BILLING_URL_TEMPLATE = platformLinkDef("whatsapp.meta_billing_url").defaultUrl;
export const isValidMetaBillingUrlTemplate = isValidPlatformLink;
export function metaBillingUrlFor(template: string | null | undefined, wabaId: string | null | undefined): string {
  return platformLinkFor("whatsapp.meta_billing_url", template, { waba_id: wabaId });
}

/**
 * Ofertas ligadas no painel admin (10/12/2026): diferente dos interruptores de
 * emergencia (que pausam algo e avisam no app), ligam o que esta a venda.
 * Booleano em platform.settings; sem a linha ou sem ler o banco, o padrao.
 */
export type PlatformFlagKey = "subscription.scale_on_sale";

export interface PlatformFlagDef {
  key: PlatformFlagKey;
  label: string;
  on: string;
  off: string;
  defaultValue: boolean;
}

export const PLATFORM_FLAGS: readonly PlatformFlagDef[] = [
  {
    key: "subscription.scale_on_sale",
    label: "Plano Scale à venda",
    on: "O Scale aparece em Planos e pode ser assinado.",
    off: "Só o Pro aparece. Quem já é Scale continua.",
    defaultValue: false,
  },
];

export function resolvePlatformFlag(key: PlatformFlagKey, stored: Record<string, unknown> | null): boolean {
  const def = PLATFORM_FLAGS.find((f) => f.key === key);
  const value = stored?.[key];
  return typeof value === "boolean" ? value : (def?.defaultValue ?? false);
}

/**
 * Textos da plataforma editaveis no painel admin (10/12/2026): contato do
 * produto e numeros de terceiros que mudam com o tempo. Texto em
 * platform.settings (nunca segredo: o app le todos os textos da tabela).
 */
export type PlatformTextKey = "contact.support_email" | "contact.instagram_url" | "whatsapp.meta_free_replies";

export interface PlatformTextDef {
  key: PlatformTextKey;
  label: string;
  usedIn: string;
  kind: "email" | "instagram_url" | "count";
  defaultValue: string;
}

export const PLATFORM_TEXTS: readonly PlatformTextDef[] = [
  {
    key: "contact.support_email",
    label: "E-mail de suporte",
    usedIn: "Rodapé do site e das páginas públicas, Termos, Privacidade e avisos de chamado para a equipe.",
    kind: "email",
    defaultValue: "contato@gestarahub.com.br",
  },
  {
    key: "contact.instagram_url",
    label: "Instagram",
    usedIn: "Rodapé do site, dados do site para o Google e e-mail de boas-vindas.",
    kind: "instagram_url",
    defaultValue: "https://www.instagram.com/gestarahub/",
  },
  {
    key: "whatsapp.meta_free_replies",
    label: "Respostas grátis por mês na Meta",
    usedIn: "\"Como funciona a cobrança\" do WhatsApp oficial (Comunicação > Conexão).",
    kind: "count",
    defaultValue: "1000",
  },
];

export function platformTextDef(key: PlatformTextKey): PlatformTextDef {
  return PLATFORM_TEXTS.find((t) => t.key === key)!;
}

export function isValidPlatformText(key: PlatformTextKey, value: string): boolean {
  const kind = platformTextDef(key).kind;
  if (kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (kind === "count") return /^\d{1,7}$/.test(value);
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "instagram.com" || url.hostname.endsWith(".instagram.com"));
  } catch {
    return false;
  }
}

/** Valor do texto: o guardado (se valido) ou o padrao. */
export function resolvePlatformText(key: PlatformTextKey, stored: unknown): string {
  return typeof stored === "string" && isValidPlatformText(key, stored.trim()) ? stored.trim() : platformTextDef(key).defaultValue;
}

/** "@gestarahub" a partir do endereco do Instagram. */
export function instagramHandleOf(url: string): string {
  try {
    return new URL(url).pathname.split("/").filter(Boolean)[0] ?? "";
  } catch {
    return "";
  }
}

export type PlatformTexts = Record<PlatformTextKey, string>;
