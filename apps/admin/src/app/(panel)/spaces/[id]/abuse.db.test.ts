import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar } from "@/test/next-mocks";
import { cleanupAdmins, createAdminUser, signInAdmin, type TestAdmin } from "@/test/admin-session";
import { ownerSql, purgeAudit } from "@/test/local";

vi.mock("next/headers", async () => (await import("@/test/next-mocks")).headersMock());
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).navigationMock());
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/**
 * Bloquear e excluir por abuso (22/12/2026, migracao 137): inativa, cancela
 * convites, barra o e-mail no cadastro, agenda 7 dias e so depois exclui de vez.
 */
const owner = ownerSql();
const admins: TestAdmin[] = [];
const orgs: string[] = [];
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

async function newSpace(email: string): Promise<string> {
  const [org] = await owner<{ id: string }[]>`
    insert into public.organizations (name, model) values ('Abuso Teste', 'classes') returning id`;
  orgs.push(org.id);
  const [user] = await owner<{ id: string }[]>`
    insert into public.users (organization_id, name, email, profile, status)
    values (${org.id}, 'Pessoa Teste', ${email}, 'owner', 'active') returning id`;
  await owner`
    insert into public.organization_invitations (organization_id, user_id, email, name, profile, token_hash, status, expires_at)
    values (${org.id}, ${user.id}, ${"convite-" + email}, 'Convidado', 'attendant', ${"hash-" + org.id}, 'pending', now() + interval '7 days')`;
  return org.id;
}

afterAll(async () => {
  await purgeAudit(owner, admins.map((a) => a.adminId), `organization_id in (${orgs.map((o) => `'${o}'`).join(",") || "''"})`);
  for (const id of orgs) {
    await owner`delete from public.audit_logs where organization_id = ${id}`.catch(() => undefined);
    await owner`delete from public.organization_invitations where organization_id = ${id}`.catch(() => undefined);
    await owner`delete from public.users where organization_id = ${id}`.catch(() => undefined);
    await owner`delete from public.organizations where id = ${id}`.catch(() => undefined);
  }
  await cleanupAdmins(admins);
  await owner.end();
});

beforeEach(() => {
  vi.resetModules();
  jar.clear();
});

async function as(role: string, name: string) {
  const admin = await createAdminUser(role, name);
  admins.push(admin);
  await signInAdmin(admin);
  return admin;
}

describe("bloquear e excluir por abuso", () => {
  it("bloqueia: inativa, cancela convites e barra o e-mail; agenda 7 dias e só depois exclui", async () => {
    const orgId = await newSpace("abuso1@abuso.teste");
    await as("platform_owner", "Dono Abuso");
    const actions = await import("./privacy-actions");

    expect(await actions.blockSpaceForAbuseAction({}, form({ spaceId: orgId, reason: "Testes de invasão" }))).toMatchObject({ ok: true });
    const [org] = await owner<{ status: string; abuse_blocked_at: Date | null }[]>`
      select status, abuse_blocked_at from public.organizations where id = ${orgId}`;
    expect(org.status).toBe("inactive");
    expect(org.abuse_blocked_at).not.toBeNull();
    const invites = await owner<{ status: string }[]>`select status from public.organization_invitations where organization_id = ${orgId}`;
    expect(invites.map((i) => i.status)).toEqual(["revoked"]);
    const [{ blocked }] = await owner<{ blocked: boolean }[]>`select public.email_blocked_for_abuse('ABUSO1@abuso.teste') as blocked`;
    expect(blocked).toBe(true);
    expect(await actions.blockSpaceForAbuseAction({}, form({ spaceId: orgId, reason: "De novo agora" }))).toMatchObject({
      error: "O espaço já está bloqueado por abuso.",
    });

    expect(await actions.scheduleAbusePurgeAction({}, form({ spaceId: orgId, reason: "Guardar a prova" }))).toMatchObject({ ok: true });
    const [{ days }] = await owner<{ days: number }[]>`
      select round(extract(epoch from (abuse_purge_after - now())) / 86400)::int as days from public.organizations where id = ${orgId}`;
    expect(days).toBe(7);
    await expect(owner`select platform.purge_abusive_space(${orgId}, 'Cedo demais', null, 'Teste', null, null)`).rejects.toThrow(
      "Os 7 dias para guardar a prova ainda não passaram.",
    );

    await owner`update public.organizations set abuse_purge_after = now() - interval '1 minute' where id = ${orgId}`;
    await owner`select platform.purge_abusive_space(${orgId}, 'Prazo vencido', null, 'Teste', null, null)`;
    const [gone] = await owner<{ status: string }[]>`select status from public.organizations where id = ${orgId}`;
    expect(gone.status).toBe("deleted");
  });

  it("agendar sem bloquear é recusado; reativar tira a marca de abuso", async () => {
    const orgId = await newSpace("abuso2@abuso.teste");
    await as("platform_owner", "Dono Abuso 2");
    const actions = await import("./privacy-actions");
    expect(await actions.scheduleAbusePurgeAction({}, form({ spaceId: orgId, reason: "Sem bloquear" }))).toMatchObject({
      error: "Bloqueie o espaço por abuso antes de agendar a exclusão.",
    });
    await actions.blockSpaceForAbuseAction({}, form({ spaceId: orgId, reason: "Cadastro falso" }));
    expect(await actions.reactivateSpaceAction({}, form({ spaceId: orgId, reason: "Foi engano" }))).toMatchObject({ ok: true });
    const [org] = await owner<{ status: string; abuse_blocked_at: Date | null }[]>`
      select status, abuse_blocked_at from public.organizations where id = ${orgId}`;
    expect(org).toMatchObject({ status: "active", abuse_blocked_at: null });
    const [{ blocked }] = await owner<{ blocked: boolean }[]>`select public.email_blocked_for_abuse('abuso2@abuso.teste') as blocked`;
    expect(blocked).toBe(false);
  });

  it("suporte não bloqueia", async () => {
    const orgId = await newSpace("abuso3@abuso.teste");
    await as("platform_support", "Suporte Abuso");
    const actions = await import("./privacy-actions");
    await expect(actions.blockSpaceForAbuseAction({}, form({ spaceId: orgId, reason: "Sem permissão" }))).rejects.toThrow();
  });
});
