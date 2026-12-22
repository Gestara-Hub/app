import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

// O preparo dos testes ja carregou o modulo de verdade: recarrega com os mocks.
vi.resetModules();
vi.doMock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.doMock("@/lib/log", () => ({ logError: vi.fn() }));
vi.doMock("@/lib/security/security-events", () => ({ recordSecurityEvent: vi.fn() }));
const { checkRateLimit } = await import("@/lib/security/rate-limit");
const options = { key: "login:1.2.3.4", maxRequests: 5, windowSeconds: 60 };

beforeEach(() => rpc.mockReset());

describe("limite de pedidos com o banco fora (22/12/2026)", () => {
  it("entrada, cadastro e códigos (failClosed): recusa", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "fora" } });
    expect(await checkRateLimit({ ...options, failClosed: true })).toBe(false);
    // Resposta quebrada (rede): o codigo cai no catch.
    rpc.mockResolvedValue(undefined);
    expect(await checkRateLimit({ ...options, failClosed: true })).toBe(false);
  });

  it("contadores internos (sem a opção): deixam passar", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "fora" } });
    expect(await checkRateLimit(options)).toBe(true);
    // Resposta quebrada (rede): o codigo cai no catch.
    rpc.mockResolvedValue(undefined);
    expect(await checkRateLimit(options)).toBe(true);
  });

  it("com o banco de pé, vale o contador", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await checkRateLimit({ ...options, failClosed: true })).toBe(true);
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await checkRateLimit({ ...options, failClosed: true })).toBe(false);
  });
});
