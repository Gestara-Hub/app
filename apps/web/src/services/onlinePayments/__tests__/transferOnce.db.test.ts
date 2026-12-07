import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AsaasApiError } from "@/lib/asaas";
import { adminClient, createTestTenant, signInAs, type TestTenant } from "@/test/db";

/**
 * Saque em dobro (19/11/2026): o mesmo pedido (clique duplo, nova tentativa)
 * so vira um saque; o mesmo valor para a mesma chave espera alguns segundos;
 * recusado pelo Asaas, libera tentar de novo com outro pedido.
 */

const createTransfer = vi.hoisted(() => vi.fn());
vi.mock("@/lib/asaas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/asaas")>()),
  createTransfer,
}));

// O codigo de confirmacao (07/12/2026) tem teste proprio; aqui so a trava.
vi.mock("../moneyOutCode", () => ({ checkMoneyOutCode: vi.fn(async () => null) }));

const { requestSubaccountTransferAction } = await import("../balanceActions");

const admin = adminClient();
let tenant: TestTenant;

function transfer(requestId: string, amountCents = 10_000) {
  return requestSubaccountTransferAction({
    organizationId: tenant.organizationId,
    amountCents,
    pixKey: "dono@exemplo.test",
    requestId,
  });
}

beforeEach(async () => {
  vi.stubEnv("ASAAS_API_KEY", "chave-de-teste");
  createTransfer.mockReset();
  createTransfer.mockResolvedValue({ id: "tra_1", status: "PENDING" });
  tenant = await createTestTenant();
  await admin.from("organizations").update({ gateway_api_key: "chave-da-subconta" }).eq("id", tenant.organizationId).throwOnError();
  await signInAs(await tenant.addUser("owner"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await tenant.remove();
});

describe("saque sem repetir", () => {
  it("o mesmo pedido duas vezes (clique duplo) vira um saque só", async () => {
    const id = randomUUID();
    const [first, second] = await Promise.all([transfer(id), transfer(id)]);

    expect([first.success, second.success].sort()).toEqual([false, true]);
    expect(createTransfer).toHaveBeenCalledTimes(1);
  });

  it("mesmo valor e chave com outro pedido, logo depois: recusa", async () => {
    expect((await transfer(randomUUID())).success).toBe(true);
    const again = await transfer(randomUUID());

    expect(again).toMatchObject({ success: false, error: expect.stringContaining("Um saque igual") });
    expect(createTransfer).toHaveBeenCalledTimes(1);
  });

  it("recusado pelo Asaas: outro pedido com o mesmo valor pode tentar de novo", async () => {
    createTransfer.mockRejectedValueOnce(new AsaasApiError("Saldo insuficiente.", 400));
    expect((await transfer(randomUUID())).success).toBe(false);

    expect((await transfer(randomUUID())).success).toBe(true);
    expect(createTransfer).toHaveBeenCalledTimes(2);
  });

  it("todo saque pedido e todo saque recusado ficam na Auditoria, sem a chave Pix", async () => {
    expect((await transfer(randomUUID(), 10_000)).success).toBe(true);
    createTransfer.mockRejectedValueOnce(new AsaasApiError("Saldo insuficiente.", 400));
    expect((await transfer(randomUUID(), 7_000)).success).toBe(false);

    const { data } = await admin
      .from("audit_logs")
      .select("summary, target, security, failed")
      .eq("organization_id", tenant.organizationId)
      .order("timestamp", { ascending: true })
      .throwOnError();
    const rows = (data ?? []).filter((r) => (r.target as { type: string }).type === "withdrawal");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ security: true, failed: false, target: { type: "withdrawal", id: "tra_1" } });
    expect(rows[0].summary).toMatch(/pediu o saque de R\$\s100,00 por Pix para a chave e-mail/);
    expect(rows[1]).toMatchObject({ security: true, failed: true });
    expect(rows[1].summary).toContain("o parceiro recusou");
    expect(rows.map((r) => r.summary).join(" ")).not.toContain("dono@exemplo.test");
  });

  it("valor diferente não é bloqueado", async () => {
    expect((await transfer(randomUUID(), 10_000)).success).toBe(true);
    expect((await transfer(randomUUID(), 5_000)).success).toBe(true);
  });
});
