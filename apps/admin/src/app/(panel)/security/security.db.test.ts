import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar } from "@/test/next-mocks";
import { cleanupAdmins, createAdminUser, signInAdmin, type TestAdmin } from "@/test/admin-session";
import { ownerSql } from "@/test/local";

vi.mock("next/headers", async () => (await import("@/test/next-mocks")).headersMock());
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).navigationMock());
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/**
 * Tela Segurança e aba Atividade (22/12/2026, migração 138): quem mais foi
 * recusado, a mesma conexão em dois espaços, filtros dos eventos e a linha do
 * tempo do espaço.
 */
const owner = ownerSql();
const admins: TestAdmin[] = [];
const tag = crypto.randomUUID().slice(0, 6);
const mark = `teste${tag}`;
let orgA = "";
let orgB = "";

beforeAll(async () => {
  const [a] = await owner<{ id: string }[]>`insert into public.organizations (name, model) values (${`Atacante ${tag}`}, 'classes') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into public.organizations (name, model) values (${`Segunda ${tag}`}, 'classes') returning id`;
  orgA = a.id;
  orgB = b.id;
  await owner`insert into public.security_events (kind, organization_id, user_id, event, detail, ip_mark) values
    ('signup', ${orgA}, 'pessoa-a', 'signup', 'guerrillamailblock.com', ${mark}),
    ('denied', ${orgA}, 'pessoa-a', 'clients.create', null, ${mark}),
    ('denied', ${orgA}, 'pessoa-a', 'clients.create', null, ${mark}),
    ('upload_refused', ${orgA}, 'pessoa-a', 'upload.type', null, ${mark}),
    ('signup', ${orgB}, 'pessoa-b', 'signup', 'guerrillamailblock.com', ${mark})`;
});

afterAll(async () => {
  await owner`delete from public.security_events where ip_mark = ${mark}`;
  await owner`delete from public.organizations where id in (${orgA}, ${orgB})`;
  await cleanupAdmins(admins);
  await owner.end();
});

beforeEach(() => {
  vi.resetModules();
  jar.clear();
});

describe("tela Segurança", () => {
  it("ranking, mesma conexão, filtros e totais", async () => {
    const admin = await createAdminUser("platform_support", "Suporte Segurança");
    admins.push(admin);
    await signInAdmin(admin);
    const security = await import("@/lib/server/security");

    const top = await security.topDenied("24h", 100);
    const attacker = top.find((row) => row.organizationId === orgA);
    expect(attacker).toMatchObject({ total: 3, uploads: 1, connections: 1, userId: "pessoa-a" });
    expect(attacker?.topEvents[0]).toBe("clients.create");

    const shared = (await security.sharedConnections("24h", 100)).find((row) => row.ipMark === mark);
    expect(shared?.spaces.map((s) => s.id).sort()).toEqual([orgA, orgB].sort());

    const byMark = await security.listSecurityEvents({ period: "24h", ipMark: mark, page: 1 });
    expect(byMark.total).toBe(5);
    const onlyUploads = await security.listSecurityEvents({ period: "24h", ipMark: mark, kind: "upload_refused", page: 1 });
    expect(onlyUploads.rows.map((r) => r.event)).toEqual(["upload.type"]);

    const signups = await security.recentSignups("24h");
    expect(signups.find((row) => row.id === orgA)).toMatchObject({ denied: 2, uploadsRefused: 1, ipMark: mark });

    const totals = await security.securityTotals("24h");
    expect(totals.denied).toBeGreaterThanOrEqual(2);
  });

  it("aba Atividade: cadastro, recusas e arquivo na linha do tempo do espaço", async () => {
    const { spaceTimeline } = await import("@/lib/server/activity");
    const items = await spaceTimeline(orgA, 1);
    expect(items.map((i) => i.kind).sort()).toEqual(["access", "security", "security", "security"]);
    expect(items.some((i) => i.title === "Arquivo recusado · upload.type")).toBe(true);
  });
});
