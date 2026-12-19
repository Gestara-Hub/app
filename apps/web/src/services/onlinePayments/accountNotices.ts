import type { SupabaseClient } from "@supabase/supabase-js";
import type { BalanceBlock, BalanceBlockReason, CommercialInfoExpiration } from "@gestarahub/contracts";
import { formatCents } from "@gestarahub/core/format";
import { balanceBlockCopy, commercialInfoCopy, type AccountNoticeCopy } from "@/lib/account-notice-copy";
import { logWarn } from "@/lib/log";
import { notifyPlanManagers, planEmailAppUrl } from "../server/planEmails";
import { recordSystemAudit } from "../server/systemAudit";

/**
 * Avisos da conta de recebimento que o parceiro manda e ninguem tratava
 * (19/12/2026, doc product/19 "Análise da conta no Asaas"):
 *
 * - Confirmacao anual dos dados (`ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRING_SOON`,
 *   40 dias antes, e `..._EXPIRED`): vencida, o parceiro recusa as chamadas da
 *   conta e o Pix e o link param.
 * - Saldo bloqueado (`BALANCE_VALUE_BLOCKED` / `UNBLOCKED`): disputa de Pix,
 *   ordem judicial, bloqueio do parceiro ou reserva de recebiveis.
 *
 * Ficam em `settings.onlinePayments` (so o servidor grava), aparecem no sino e
 * na tela e vao por e-mail ao dono e ao gerente, uma vez cada. Modulo so do
 * servidor, sem "use server".
 */

type OnlineSettings = {
  commercialInfoExpiration?: CommercialInfoExpiration;
  balanceBlocks?: BalanceBlock[];
};

/** O bastante para o sino e a tela; os antigos seguem na Auditoria. */
const MAX_BLOCKS = 10;

async function organizationOfAccount(admin: SupabaseClient, accountId: string): Promise<string | null> {
  const { data } = await admin.from("organizations").select("id").eq("gateway_account_id", accountId).throwOnError().maybeSingle();
  return data?.id ? String(data.id) : null;
}

/** Le e grava `settings.onlinePayments`; `change` devolve o mesmo objeto quando nada muda. */
async function updateOnline(
  admin: SupabaseClient,
  organizationId: string,
  change: (online: OnlineSettings) => OnlineSettings,
): Promise<boolean> {
  const { data: org } = await admin.from("organizations").select("settings").eq("id", organizationId).throwOnError().maybeSingle();
  if (!org) return false;
  const settings = (org.settings as Record<string, unknown> | null) ?? {};
  const online = (settings.onlinePayments as OnlineSettings | undefined) ?? {};
  const next = change(online);
  if (next === online) return false;
  await admin
    .from("organizations")
    .update({ settings: { ...settings, onlinePayments: next } })
    .eq("id", organizationId)
    .throwOnError();
  return true;
}

async function emailManagers(admin: SupabaseClient, organizationId: string, copy: AccountNoticeCopy): Promise<void> {
  try {
    await notifyPlanManagers(admin, organizationId, {
      title: copy.title,
      text: copy.text,
      action: copy.action,
      actionUrl: `${planEmailAppUrl()}${copy.href}`,
    });
  } catch (error) {
    logWarn("[accountNotices] E-mail do aviso da conta de recebimento não enviado:", error);
  }
}

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value);

/**
 * Dados da conta para confirmar (aviso do parceiro). O mesmo prazo e situacao
 * repetidos nao avisam de novo. Devolve o espaco, ou `null` sem conta ligada.
 */
export async function recordCommercialInfoExpiration(
  admin: SupabaseClient,
  accountId: string,
  event: string,
  scheduledDate: string | null | undefined,
): Promise<string | null> {
  const organizationId = await organizationOfAccount(admin, accountId);
  if (!organizationId) return null;
  const expired = event.endsWith("_EXPIRED");
  let notice: CommercialInfoExpiration | null = null;
  await updateOnline(admin, organizationId, (online) => {
    const before = online.commercialInfoExpiration;
    const date = isDate(scheduledDate) ? scheduledDate.slice(0, 10) : before?.scheduledDate;
    if (!date) return online;
    if (before && before.scheduledDate === date && before.expired === expired) return online;
    notice = { scheduledDate: date, expired, at: new Date().toISOString() };
    return { ...online, commercialInfoExpiration: notice };
  });
  if (!notice) return organizationId;
  await recordSystemAudit(admin, "webhook.asaas", {
    organizationId,
    action: "updated",
    target: { type: "settings", id: organizationId, label: "Recebimentos online" },
    predicate: expired
      ? "avisou que os dados da conta de recebimento venceram: o Pix e o link de pagamento param até confirmar"
      : `pediu para confirmar os dados da conta de recebimento até ${String((notice as CommercialInfoExpiration).scheduledDate).split("-").reverse().join("/")}`,
    security: true,
    ...(expired ? { failed: true } : {}),
  });
  await emailManagers(admin, organizationId, commercialInfoCopy(notice));
  return organizationId;
}

/** Dados confirmados no parceiro: o aviso sai. */
export async function clearCommercialInfoExpiration(admin: SupabaseClient, organizationId: string): Promise<void> {
  await updateOnline(admin, organizationId, (online) => {
    if (!online.commercialInfoExpiration) return online;
    const { commercialInfoExpiration: _done, ...rest } = online;
    void _done;
    return rest;
  });
}

const REASONS: Record<string, BalanceBlockReason> = {
  PIX_INFRACTION: "pix_dispute",
  JUDICIAL: "judicial",
  ADMINISTRATIVE: "administrative",
  CONTRACTUAL_EFFECT: "receivables",
};

export interface BalanceEvent {
  eventId: string;
  blocked: boolean;
  value?: number;
  type?: string;
  paymentId?: string | null;
}

/**
 * Saldo bloqueado ou liberado (aviso do parceiro). Bloqueado: entra na lista e
 * avisa. Liberado: sai o bloqueio da mesma origem e valor (o parceiro nao liga
 * os dois avisos por id). Devolve o espaco, ou `null` sem conta ligada.
 */
export async function recordBalanceEvent(admin: SupabaseClient, accountId: string, input: BalanceEvent): Promise<string | null> {
  const organizationId = await organizationOfAccount(admin, accountId);
  if (!organizationId) return null;
  const amountCents = Math.round((Number(input.value) || 0) * 100);
  const reason = REASONS[input.type ?? ""] ?? "other";
  const paymentId = input.paymentId || undefined;
  let added: BalanceBlock | null = null;
  let released = false;
  await updateOnline(admin, organizationId, (online) => {
    const current = online.balanceBlocks ?? [];
    if (input.blocked) {
      if (current.some((b) => b.id === input.eventId)) return online;
      added = {
        id: input.eventId,
        reason,
        amountCents,
        at: new Date().toISOString(),
        ...(paymentId ? { gatewayPaymentId: paymentId } : {}),
      };
      return { ...online, balanceBlocks: [added, ...current].slice(0, MAX_BLOCKS) };
    }
    const sameBlock = (b: BalanceBlock) =>
      b.reason === reason && b.amountCents === amountCents && (!paymentId || !b.gatewayPaymentId || b.gatewayPaymentId === paymentId);
    // O mais antigo da mesma origem e valor (a lista guarda o mais novo primeiro).
    const index = current.map(sameBlock).lastIndexOf(true);
    if (index < 0) return online;
    released = true;
    return { ...online, balanceBlocks: current.filter((_, i) => i !== index) };
  });
  if (!added && !released) return organizationId;
  await recordSystemAudit(admin, "webhook.asaas", {
    organizationId,
    action: "updated",
    target: { type: "settings", id: organizationId, label: "Recebimentos online" },
    predicate: input.blocked
      ? `bloqueou ${formatCents(amountCents)} no saldo da conta de recebimento`
      : `liberou ${formatCents(amountCents)} que estava bloqueado no saldo`,
    security: true,
  });
  if (added) await emailManagers(admin, organizationId, balanceBlockCopy(added));
  return organizationId;
}
