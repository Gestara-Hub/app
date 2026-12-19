import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BalanceBlock, CommercialInfoExpiration } from "@gestarahub/contracts";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";

/**
 * Avisos da conta de recebimento (19/12/2026): dados a confirmar e saldo
 * bloqueado. O dono e o gerente veem e recebem um e-mail, uma vez cada.
 */

const email = vi.hoisted(() => ({ sendPlanNoticeEmail: vi.fn() }));
vi.mock("@/lib/email/ses", () => email);

const { clearCommercialInfoExpiration, recordBalanceEvent, recordCommercialInfoExpiration } = await import("../accountNotices");

const admin = adminClient();
let tenant: TestTenant;
let account: string;

async function online() {
  const { data } = await admin.from("organizations").select("settings").eq("id", tenant.organizationId).single();
  return ((data?.settings as { onlinePayments?: object })?.onlinePayments ?? {}) as {
    commercialInfoExpiration?: CommercialInfoExpiration;
    balanceBlocks?: BalanceBlock[];
    enabled?: boolean;
  };
}

beforeEach(async () => {
  vi.clearAllMocks();
  email.sendPlanNoticeEmail.mockResolvedValue({ ok: true });
  tenant = await createTestTenant();
  account = `acc_${randomUUID()}`;
  const { data } = await admin.from("organizations").select("settings").eq("id", tenant.organizationId).single();
  const settings = (data?.settings as Record<string, unknown> | null) ?? {};
  await admin
    .from("organizations")
    .update({ gateway_account_id: account, settings: { ...settings, onlinePayments: { enabled: true } } })
    .eq("id", tenant.organizationId)
    .throwOnError();
});

afterEach(async () => {
  await tenant.remove();
});

describe("dados da conta a confirmar", () => {
  it("avisa uma vez por prazo e situação, mantém o resto da configuração e sai ao confirmar", async () => {
    const soon = "ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRING_SOON";
    expect(await recordCommercialInfoExpiration(admin, account, soon, "2027-01-28")).toBe(tenant.organizationId);
    expect(await online()).toMatchObject({ enabled: true, commercialInfoExpiration: { scheduledDate: "2027-01-28", expired: false } });
    const sent = email.sendPlanNoticeEmail.mock.calls.length;
    expect(sent).toBeGreaterThan(0);
    expect(email.sendPlanNoticeEmail.mock.calls[0][0]).toMatchObject({ title: "Confirme os dados da conta de recebimento" });

    await recordCommercialInfoExpiration(admin, account, soon, "2027-01-28");
    expect(email.sendPlanNoticeEmail).toHaveBeenCalledTimes(sent);

    // Venceu: avisa de novo, agora urgente (sem data no aviso, fica a que ja tinha).
    await recordCommercialInfoExpiration(admin, account, "ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRED", null);
    expect((await online()).commercialInfoExpiration).toMatchObject({ scheduledDate: "2027-01-28", expired: true });
    expect(email.sendPlanNoticeEmail).toHaveBeenCalledTimes(sent * 2);
    expect(email.sendPlanNoticeEmail.mock.calls[sent][0]).toMatchObject({ title: "Pix e link de pagamento parados" });

    await clearCommercialInfoExpiration(admin, tenant.organizationId);
    const after = await online();
    expect(after.commercialInfoExpiration).toBeUndefined();
    expect(after.enabled).toBe(true);
  });

  it("conta que não é de espaço: ignora", async () => {
    expect(await recordCommercialInfoExpiration(admin, "acc_de_fora", "ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRED", "2027-01-28")).toBeNull();
    expect(email.sendPlanNoticeEmail).not.toHaveBeenCalled();
  });
});

describe("saldo bloqueado", () => {
  it("bloqueio entra uma vez e avisa; o desbloqueio da mesma origem e valor tira", async () => {
    const pix = { blocked: true, value: 150.5, type: "PIX_INFRACTION", paymentId: "pay_1" };
    await recordBalanceEvent(admin, account, { eventId: "evt_1", ...pix });
    await recordBalanceEvent(admin, account, { eventId: "evt_1", ...pix });
    await recordBalanceEvent(admin, account, { eventId: "evt_2", blocked: true, value: 900, type: "JUDICIAL", paymentId: null });
    expect((await online()).balanceBlocks?.map((b) => [b.reason, b.amountCents])).toEqual([
      ["judicial", 90000],
      ["pix_dispute", 15050],
    ]);
    const blockMails = email.sendPlanNoticeEmail.mock.calls.filter(([m]) => m.title === "Valor bloqueado no saldo");
    expect(blockMails.length).toBeGreaterThan(0);
    const perBlock = blockMails.length / 2;

    // Liberado: sai so o da mesma origem e valor, sem e-mail.
    await recordBalanceEvent(admin, account, { eventId: "evt_3", ...pix, blocked: false });
    expect((await online()).balanceBlocks?.map((b) => b.reason)).toEqual(["judicial"]);
    expect(email.sendPlanNoticeEmail.mock.calls.filter(([m]) => m.title === "Valor bloqueado no saldo")).toHaveLength(perBlock * 2);

    // Desbloqueio sem bloqueio igual guardado: nada muda.
    await recordBalanceEvent(admin, account, { eventId: "evt_4", blocked: false, value: 10, type: "ADMINISTRATIVE" });
    expect((await online()).balanceBlocks).toHaveLength(1);
  });
});
