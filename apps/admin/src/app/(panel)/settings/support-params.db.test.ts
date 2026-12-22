import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar } from "@/test/next-mocks";
import { cleanupAdmins, createAdminUser, signInAdmin, type TestAdmin } from "@/test/admin-session";
import { ownerSql, purgeAudit } from "@/test/local";

vi.mock("next/headers", async () => (await import("@/test/next-mocks")).headersMock());
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).navigationMock());
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/**
 * Parametros do suporte pelo painel (19/12/2026): numero dentro do limite,
 * reais viram centavos, e-mail vazio desliga, e o limite do assistente que o
 * banco le muda na hora.
 */
const owner = ownerSql();
const admins: TestAdmin[] = [];
const KEYS = ["support.reply_target_business_days", "support.bot_monthly_budget_cents", "support.notify_email", "support.bot_daily_messages_per_user"];
let saved: { key: string; value: unknown }[] = [];
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeAll(async () => {
  saved = await owner<{ key: string; value: unknown }[]>`select key, value from platform.settings where key = any(${KEYS})`;
});

afterAll(async () => {
  for (const row of saved) await owner`update platform.settings set value = ${owner.json(row.value as never)} where key = ${row.key}`;
  await purgeAudit(owner, admins.map((a) => a.adminId));
  await cleanupAdmins(admins);
  await owner.end();
});

beforeEach(() => {
  vi.resetModules();
  jar.clear();
});

describe("parâmetros do suporte", () => {
  it("grava número, reais e e-mail; recusa fora do limite", async () => {
    const admin = await createAdminUser("platform_owner", "Dono Parâmetros");
    admins.push(admin);
    await signInAdmin(admin);
    const actions = await import("./actions");

    expect(await actions.setSupportParamAction(null, form({ key: "support.reply_target_business_days", value: "3" }))).toEqual({ ok: true });
    expect(await actions.setSupportParamAction(null, form({ key: "support.reply_target_business_days", value: "0" }))).toMatchObject({ ok: false });
    expect(await actions.setSupportParamAction(null, form({ key: "support.bot_monthly_budget_cents", value: "1.250,50" }))).toEqual({ ok: true });
    expect(await actions.setSupportParamAction(null, form({ key: "support.notify_email", value: "sem-arroba" }))).toMatchObject({ ok: false });
    expect(await actions.setSupportParamAction(null, form({ key: "support.notify_email", value: "" }))).toEqual({ ok: true });
    expect(await actions.setSupportParamAction(null, form({ key: "support.bot_daily_messages_per_user", value: "12" }))).toEqual({ ok: true });

    const rows = await owner<{ key: string; value: unknown }[]>`select key, value from platform.settings where key = any(${KEYS})`;
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(byKey["support.reply_target_business_days"]).toBe(3);
    expect(byKey["support.bot_monthly_budget_cents"]).toBe(125050);
    expect(byKey["support.notify_email"]).toBe("");
    // A funcao do banco que limita o assistente le o numero novo.
    const [{ limit }] = await owner<{ limit: number }[]>`select (value)::int as limit from platform.settings where key = 'support.bot_daily_messages_per_user'`;
    expect(limit).toBe(12);
  });
});
