import { beforeEach, describe, expect, it, vi } from "vitest";

const limits = new Map<string, number>();
vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: async ({ key, maxRequests }: { key: string; maxRequests: number }) => {
    const n = (limits.get(key) ?? 0) + 1;
    limits.set(key, n);
    return n <= maxRequests;
  },
}));
const pending: Promise<unknown>[] = [];
vi.mock("@/lib/log/server-sink", () => ({
  keepRequestAlive: (p: Promise<unknown>) => pending.push(p),
  requestOrganizationId: () => "org-1",
  requestUserId: () => "user-1",
}));
const reportError = vi.fn(async () => "REF");
vi.mock("@/lib/log", () => ({ reportError }));
const sendSecurityAlertEmail = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/email/ses", () => ({ sendSecurityAlertEmail }));

const recordSecurityEvent = vi.fn();
vi.mock("@/lib/security/security-events", () => ({ recordSecurityEvent }));

const { noteDeniedRequest, DENIED_BURST_LIMIT } = await import("../denied-alert");

async function deny(times: number, status = 403, who?: { userId: string }) {
  for (let i = 0; i < times; i++) noteDeniedRequest(status, "clients.create", who);
  await Promise.all(pending.splice(0));
}

beforeEach(() => {
  limits.clear();
  reportError.mockClear();
  sendSecurityAlertEmail.mockClear();
  process.env.ERROR_DIGEST_EMAIL = "equipe@exemplo.test";
  delete process.env.E2E_NOW;
});

describe("alerta de pedidos recusados em série", () => {
  it("até o limite não avisa; passou, avisa uma vez por hora", async () => {
    await deny(DENIED_BURST_LIMIT);
    expect(sendSecurityAlertEmail).not.toHaveBeenCalled();
    await deny(5);
    expect(sendSecurityAlertEmail).toHaveBeenCalledTimes(1);
    expect(recordSecurityEvent).toHaveBeenCalledWith(expect.objectContaining({ kind: "denied", event: "clients.create", userId: "user-1" }));
    expect(reportError).toHaveBeenCalledWith("security.denied_burst", expect.stringContaining("user-1"), expect.objectContaining({ level: "warn" }));
  });

  it("sessão vencida (401) não conta; cada pessoa tem sua contagem", async () => {
    await deny(DENIED_BURST_LIMIT + 5, 401);
    expect(sendSecurityAlertEmail).not.toHaveBeenCalled();
    await deny(DENIED_BURST_LIMIT, 415, { userId: "user-2" });
    await deny(DENIED_BURST_LIMIT, 403);
    expect(sendSecurityAlertEmail).not.toHaveBeenCalled();
  });
});
