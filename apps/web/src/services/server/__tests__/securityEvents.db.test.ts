import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";

/**
 * Eventos de seguranca (22/12/2026, migracao 138): a recusa grava uma linha com
 * a marca do IP (sem o endereco) e o limite estourado grava so o prefixo.
 */
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7", "next-action": "abc" }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => { throw new Error("fora"); } }));

const admin = adminClient();
let tenant: TestTenant;

beforeEach(async () => {
  tenant = await createTestTenant();
});

afterEach(async () => {
  await admin.from("security_events").delete().eq("organization_id", tenant.organizationId);
  await admin.from("security_events").delete().eq("event", "teste_limite");
  await tenant.remove();
});

async function rowsFor(filter: (q: ReturnType<typeof admin.from>) => unknown) {
  for (let i = 0; i < 20; i++) {
    const { data } = (await filter(admin.from("security_events"))) as { data: Record<string, unknown>[] | null };
    if (data?.length) return data;
    await new Promise((r) => setTimeout(r, 100));
  }
  return [];
}

describe("eventos de segurança", () => {
  it("recusa grava tipo, ação, espaço e a marca do IP, sem o endereço", async () => {
    const { recordSecurityEvent, markIp } = await import("@/lib/security/security-events");
    recordSecurityEvent({ kind: "denied", event: "clients.create", userId: tenant.owner.id, organizationId: tenant.organizationId });
    const rows = await rowsFor((q) => (q as never as { select: (s: string) => { eq: (c: string, v: string) => unknown } }).select("*").eq("organization_id", tenant.organizationId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "denied", event: "clients.create", user_id: tenant.owner.id, ip_mark: markIp("203.0.113.7") });
    expect(JSON.stringify(rows[0])).not.toContain("203.0.113.7");
  });

  it("limite estourado vira evento só com o prefixo da chave", async () => {
    const { checkRateLimit } = await import("@/lib/security/rate-limit");
    const key = `teste_limite:alguem@exemplo.test:${Date.now()}`;
    expect(await checkRateLimit({ key, maxRequests: 1, windowSeconds: 60 })).toBe(true);
    expect(await checkRateLimit({ key, maxRequests: 1, windowSeconds: 60 })).toBe(false);
    const rows = await rowsFor((q) => (q as never as { select: (s: string) => { eq: (c: string, v: string) => unknown } }).select("*").eq("event", "teste_limite"));
    expect(rows[0]).toMatchObject({ kind: "rate_limited", event: "teste_limite" });
    expect(JSON.stringify(rows)).not.toContain("alguem@exemplo.test");
  });
});
