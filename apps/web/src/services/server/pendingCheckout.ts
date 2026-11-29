import type { SupabaseClient } from "@supabase/supabase-js";
import type { Subscription } from "@gestarahub/contracts";
import { AsaasApiError, cancelSubscription, getPayment } from "@/lib/asaas";
import { logWarn } from "@/lib/log";
import { selectAllRows } from "@/lib/supabase/select-all";
import { confirmSubscriptionPayment, PAID_STATUSES, readOrganizationSubscription, writeOrganizationSubscription } from "./subscription";

/**
 * Pix do checkout do plano ainda nao pago (27/11/2026, doc product/13 §6
 * "Pix do checkout pendente"). Antes o checkout criava a assinatura no Asaas e
 * nao guardava nada: sair e voltar gerava outra, e a anterior seguia viva no
 * Asaas gerando cobranca todo mes (e um QR antigo pago cobrava em dobro).
 * Agora fica em `subscription.pendingCheckout`: o checkout reabre o QR, gerar
 * outro cancela este, pagar limpa, e esquecido por 3 dias a rotina cancela.
 * Modulo so do servidor, sem "use server".
 */

export const PENDING_CHECKOUT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type PendingCheckout = NonNullable<Subscription["pendingCheckout"]>;

/** Cancela a assinatura pendente no Asaas (ja apagada: segue). */
export async function cancelPendingCheckoutInAsaas(asaasSubscriptionId: string): Promise<void> {
  if (asaasSubscriptionId.startsWith("sub_mock_")) return;
  try {
    await cancelSubscription(asaasSubscriptionId);
  } catch (error) {
    if (error instanceof AsaasApiError && error.status === 404) return;
    throw error;
  }
}

/** Grava o Pix pendente no plano do espaco (Gratis ou cortesia continuam como estao). */
export async function savePendingCheckout(
  admin: SupabaseClient,
  organizationId: string,
  pending: PendingCheckout,
): Promise<void> {
  const current = await readOrganizationSubscription(admin, organizationId);
  await writeOrganizationSubscription(admin, organizationId, { ...(current ?? { tier: "free" }), pendingCheckout: pending });
}

/** Tira o Pix pendente do plano (e, se pedido, cancela no Asaas). */
export async function dropPendingCheckout(
  admin: SupabaseClient,
  organizationId: string,
  options: { cancelInAsaas: boolean },
): Promise<void> {
  const current = await readOrganizationSubscription(admin, organizationId);
  const pending = current?.pendingCheckout;
  if (!current || !pending) return;
  if (options.cancelInAsaas) await cancelPendingCheckoutInAsaas(pending.asaasSubscriptionId);
  const { pendingCheckout: _dropped, ...rest } = current;
  void _dropped;
  await writeOrganizationSubscription(admin, organizationId, rest);
}

/**
 * Rotina diaria: Pix de checkout com mais de 3 dias. Pago (aviso perdido): liga
 * o plano. Senao: cancela no Asaas e tira do plano.
 */
export async function expireStalePendingCheckouts(
  admin: SupabaseClient,
  now = Date.now(),
  options: { organizationIds?: string[] } = {},
): Promise<{ activated: number; canceled: number }> {
  const { data: orgs, error } = await selectAllRows(() => {
    let query = admin.from("organizations").select("id, subscription").not("subscription->pendingCheckout", "is", null);
    if (options.organizationIds) query = query.in("id", options.organizationIds);
    return query;
  });
  if (error) throw error;
  const result = { activated: 0, canceled: 0 };
  for (const org of orgs ?? []) {
    const organizationId = String(org.id);
    const pending = (org.subscription as Subscription | null)?.pendingCheckout;
    if (!pending || now - Date.parse(pending.createdAt) < PENDING_CHECKOUT_MAX_AGE_MS) continue;
    try {
      const payment = await getPayment(pending.paymentId).catch((err: unknown) => {
        if (err instanceof AsaasApiError && err.status === 404) return null;
        throw err;
      });
      if (payment && PAID_STATUSES.includes(payment.status)) {
        await confirmSubscriptionPayment(admin, organizationId, pending.paymentId);
        result.activated += 1;
        continue;
      }
      await dropPendingCheckout(admin, organizationId, { cancelInAsaas: true });
      result.canceled += 1;
    } catch (err) {
      logWarn("[pendingCheckout] Pix pendente do checkout não conferido agora:", err);
    }
  }
  return result;
}
