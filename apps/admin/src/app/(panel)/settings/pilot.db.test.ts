import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar } from "@/test/next-mocks";
import { cleanupAdmins, createAdminUser, signInAdmin, type TestAdmin } from "@/test/admin-session";
import { ownerSql, purgeAudit } from "@/test/local";

vi.mock("next/headers", async () => (await import("@/test/next-mocks")).headersMock());
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).navigationMock());
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/**
 * Piloto de novidade (07/12/2026): por e tirar um espaco do piloto aparece na
 * Auditoria do espaco (autor "Suporte do GestaraHub"), alem da do painel.
 */
const owner = ownerSql();
const admins: TestAdmin[] = [];
let orgId = "";
let before: { mode: string; organization_ids: string[] } | undefined;
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeAll(async () => {
  const [row] = await owner<{ id: string }[]>`
    insert into public.organizations (name, model) values ('Piloto Auditoria Teste', 'classes') returning id`;
  orgId = row.id;
  [before] = await owner<{ mode: string; organization_ids: string[] }[]>`
    select mode, organization_ids from platform.feature_rollouts where feature = 'student_area'`;
});

afterAll(async () => {
  if (before) {
    await owner`update platform.feature_rollouts set mode = ${before.mode}, organization_ids = ${before.organization_ids} where feature = 'student_area'`;
  } else {
    await owner`delete from platform.feature_rollouts where feature = 'student_area'`;
  }
  await purgeAudit(owner, admins.map((a) => a.adminId), `organization_id = '${orgId}'`);
  await owner`delete from public.audit_logs where organization_id = ${orgId}`.catch(() => undefined);
  await owner`delete from public.organizations where id = ${orgId}`;
  await cleanupAdmins(admins);
  await owner.end();
});

beforeEach(() => {
  vi.resetModules();
  jar.clear();
});

describe("piloto de novidade", () => {
  it("pôr e tirar do piloto registra na Auditoria do espaço", async () => {
    const admin = await createAdminUser("platform_owner", "Dono Piloto");
    admins.push(admin);
    await signInAdmin(admin);
    const actions = await import("./actions");

    expect(await actions.addPilotSpaceAction(null, form({ feature: "student_area", space: orgId }))).toEqual({ ok: true });
    await actions.removePilotSpaceAction(form({ feature: "student_area", organizationId: orgId }));

    const rows = await owner<{ summary: string; source: string; security: boolean; actor: { name: string } }[]>`
      select summary, source, security, actor from public.audit_logs where organization_id = ${orgId} order by timestamp`;
    expect(rows.map((r) => r.summary)).toEqual([
      'Suporte do GestaraHub liberou a novidade "Área do aluno e do professor" para este espaço (piloto)',
      'Suporte do GestaraHub tirou este espaço do piloto da novidade "Área do aluno e do professor"',
    ]);
    expect(rows.every((r) => r.source === "platform" && r.security && r.actor.name === "Suporte do GestaraHub")).toBe(true);
  });
});
