import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Subscription } from "@gestarahub/contracts";
import { AsaasApiError } from "@/lib/asaas";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";

/**
 * Pix do checkout do plano pendente (27/11/2026): guardado no plano, gerar
 * outro cancela o anterior no Asaas, e esquecido por 3 dias a rotina cancela
 * (ou liga o plano, se foi pago com o aviso perdido).
 */

const asaas = vi.hoisted(() => ({ cancelSubscription: vi.fn(), getPayment: vi.fn() }));
vi.mock("@/lib/asaas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/asaas")>()),
  ...asaas,
}));
const confirm = vi.hoisted(() => vi.fn());
vi.mock("../subscription", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../subscription")>()),
  confirmSubscriptionPayment: confirm,
}));

const { dropPendingCheckout, expireStalePendingCheckouts, savePendingCheckout, PENDING_CHECKOUT_MAX_AGE_MS } = await import("../pendingCheckout");

const admin = adminClient();
let tenant: TestTenant;

async function subscription(): Promise<Subscription | null> {
  const { data } = await admin.from("organizations").select("subscription").eq("id", tenant.organizationId).single();
  return (data?.subscription as Subscription | null) ?? null;
}

const pending = (over: Partial<NonNullable<Subscription["pendingCheckout"]>> = {}) => ({
  asaasSubscriptionId: "sub_1",
  paymentId: "pay_1",
  tier: "pro" as const,
  interval: "monthly" as const,
  createdAt: new Date().toISOString(),
  ...over,
});

beforeEach(async () => {
  vi.clearAllMocks();
  asaas.cancelSubscription.mockResolvedValue({});
  tenant = await createTestTenant();
  await admin.from("organizations").update({ subscription: { tier: "free" } }).eq("id", tenant.organizationId).throwOnError();
});

afterEach(async () => {
  await tenant.remove();
});

describe("Pix do checkout pendente", () => {
  it("guarda no plano sem mudar o Grátis; tirar cancela no Asaas", async () => {
    await savePendingCheckout(admin, tenant.organizationId, pending());
    expect(await subscription()).toMatchObject({ tier: "free", pendingCheckout: { asaasSubscriptionId: "sub_1" } });

    await dropPendingCheckout(admin, tenant.organizationId, { cancelInAsaas: true });
    expect(asaas.cancelSubscription).toHaveBeenCalledWith("sub_1");
    expect((await subscription())?.pendingCheckout).toBeUndefined();
    expect((await subscription())?.tier).toBe("free");
  });

  it("já apagado no Asaas (404): segue e limpa", async () => {
    await savePendingCheckout(admin, tenant.organizationId, pending());
    asaas.cancelSubscription.mockRejectedValue(new AsaasApiError("Not found", 404));
    await dropPendingCheckout(admin, tenant.organizationId, { cancelInAsaas: true });
    expect((await subscription())?.pendingCheckout).toBeUndefined();
  });

  it("rotina: com menos de 3 dias fica; esquecido e sem pagar, cancela", async () => {
    await savePendingCheckout(admin, tenant.organizationId, pending());
    asaas.getPayment.mockResolvedValue({ status: "PENDING" });
    const only = { organizationIds: [tenant.organizationId] };

    expect(await expireStalePendingCheckouts(admin, Date.now(), only)).toEqual({ activated: 0, canceled: 0 });
    expect((await subscription())?.pendingCheckout).toBeDefined();

    expect(await expireStalePendingCheckouts(admin, Date.now() + PENDING_CHECKOUT_MAX_AGE_MS + 1000, only)).toEqual({ activated: 0, canceled: 1 });
    expect(asaas.cancelSubscription).toHaveBeenCalledWith("sub_1");
    expect((await subscription())?.pendingCheckout).toBeUndefined();
  });

  it("rotina: esquecido mas pago (aviso perdido), liga o plano", async () => {
    await savePendingCheckout(admin, tenant.organizationId, pending());
    asaas.getPayment.mockResolvedValue({ status: "RECEIVED" });
    const result = await expireStalePendingCheckouts(admin, Date.now() + PENDING_CHECKOUT_MAX_AGE_MS + 1000, {
      organizationIds: [tenant.organizationId],
    });
    expect(result).toEqual({ activated: 1, canceled: 0 });
    expect(confirm).toHaveBeenCalledWith(expect.anything(), tenant.organizationId, "pay_1");
    expect(asaas.cancelSubscription).not.toHaveBeenCalled();
  });
});
