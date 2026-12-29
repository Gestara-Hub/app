import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, createTestTenant, ownerSql, signInAs, type TestTenant } from "@/test/db";

/**
 * Registros de acesso com IP por 6 meses e auditoria que so acrescenta
 * (28/12/2026, migracao 144).
 */
const request = vi.hoisted(() => ({ ip: "203.0.113.7" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": `${request.ip}, 10.0.0.1` }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
}));

const admin = adminClient();
let tenant: TestTenant;
let sql: Awaited<ReturnType<typeof ownerSql>>;

beforeEach(async () => {
  request.ip = "203.0.113.7";
  tenant = await createTestTenant();
  sql = await ownerSql();
});

afterEach(async () => {
  await sql`delete from public.access_logs where organization_id = ${tenant.organizationId}`;
  await sql.end();
  await tenant.remove();
});

const logs = () => sql`
  select kind, user_id, host(ip) as ip from public.access_logs
   where organization_id = ${tenant.organizationId} order by id`;

async function waitFor(count: number) {
  for (let i = 0; i < 30; i++) {
    const rows = await logs();
    if (rows.length >= count) return rows;
    await new Promise((r) => setTimeout(r, 100));
  }
  return logs();
}

describe("registros de acesso", () => {
  it("a entrada grava pessoa, espaço e IP", async () => {
    const { recordSecurityEvent } = await import("@/lib/security/security-events");
    recordSecurityEvent({ kind: "login", event: "login", userId: tenant.owner.id, organizationId: tenant.organizationId });
    expect(await waitFor(1)).toEqual([{ kind: "login", user_id: tenant.owner.id, ip: "203.0.113.7" }]);
  });

  it("o uso grava uma vez por hora e IP; IP novo grava de novo", async () => {
    const { recordAccess } = await import("@/lib/security/access-log");
    const use = { kind: "use" as const, userId: tenant.owner.id, organizationId: tenant.organizationId };
    recordAccess(use);
    await waitFor(1);
    recordAccess(use);
    // Outro processo, sem a memoria deste: o banco tambem nao repete.
    await admin.rpc("record_access", { p_kind: "use", p_user_id: use.userId, p_organization_id: use.organizationId, p_ip: request.ip }).throwOnError();
    expect(await logs()).toHaveLength(1);
    request.ip = "2001:db8::1";
    recordAccess(use);
    expect((await waitFor(2)).map((r) => r.ip)).toEqual(["203.0.113.7", "2001:db8::1"]);
  });

  it("endereço inválido: grava o acesso sem IP", async () => {
    request.ip = "não-é-ip".normalize("NFD").replace(/[^\x20-\x7e]/g, "");
    const { recordAccess } = await import("@/lib/security/access-log");
    recordAccess({ kind: "use", userId: tenant.owner.id, organizationId: tenant.organizationId });
    expect(await waitFor(1)).toMatchObject([{ kind: "use", ip: null }]);
  });

  it("nem o servidor do app nem o dono leem, mudam ou apagam", async () => {
    const client = await signInAs(tenant.owner);
    for (const db of [admin, client]) {
      expect((await db.from("access_logs").select("id").limit(1)).error?.code).toBe("42501");
      expect((await db.from("access_logs").delete().eq("user_id", tenant.owner.id)).error?.code).toBe("42501");
    }
    const { error } = await client.rpc("record_access", { p_kind: "use", p_user_id: "x", p_organization_id: null, p_ip: null });
    expect(error?.code).toBe("42501");
  });

  it("a limpeza guarda 6 meses", async () => {
    await sql`insert into public.access_logs (kind, user_id, organization_id, created_at) values
      ('login', 'velho', ${tenant.organizationId}, now() - interval '6 months 1 day'),
      ('login', 'novo', ${tenant.organizationId}, now() - interval '6 months' + interval '1 day')`;
    await admin.from("security_events").insert([
      { kind: "login", event: "velho", organization_id: tenant.organizationId, created_at: new Date(Date.now() - 190 * 86_400_000).toISOString() },
      { kind: "login", event: "novo", organization_id: tenant.organizationId, created_at: new Date(Date.now() - 120 * 86_400_000).toISOString() },
    ]).throwOnError();
    await sql`select public.prune_access_logs(), public.prune_security_events()`;
    expect((await logs()).map((r) => r.user_id)).toEqual(["novo"]);
    const { data } = await admin.from("security_events").select("event").eq("organization_id", tenant.organizationId);
    expect(data).toEqual([{ event: "novo" }]);
    await admin.from("security_events").delete().eq("organization_id", tenant.organizationId);
  });
});

describe("auditoria do espaço só acrescenta", () => {
  it("nem o servidor nem o dono do banco mudam, apagam ou esvaziam", async () => {
    const id = randomUUID();
    await admin.from("audit_logs").insert({
      id, organization_id: tenant.organizationId, actor: { kind: "system" }, action: "created",
      target: { type: "settings" }, summary: "linha de teste",
    }).throwOnError();
    expect((await admin.from("audit_logs").update({ summary: "outra" }).eq("id", id)).error?.code).toBe("42501");
    expect((await admin.from("audit_logs").delete().eq("id", id)).error?.code).toBe("42501");
    await expect(sql`update public.audit_logs set summary = 'outra' where id = ${id}`).rejects.toMatchObject({ code: "42501" });
    await expect(sql`delete from public.audit_logs where id = ${id}`).rejects.toMatchObject({ code: "42501" });
    await expect(sql`truncate public.audit_logs`).rejects.toMatchObject({ code: "42501" });
    const { data } = await admin.from("audit_logs").select("summary").eq("id", id).single();
    expect(data?.summary).toBe("linha de teste");
  });

  it("apagar o espaço inteiro ainda funciona", async () => {
    const other = await createTestTenant();
    await admin.from("audit_logs").insert({
      id: randomUUID(), organization_id: other.organizationId, actor: { kind: "system" }, action: "created",
      target: { type: "settings" }, summary: "sai junto",
    }).throwOnError();
    await admin.from("organizations").delete().eq("id", other.organizationId).throwOnError();
    const { data } = await admin.from("audit_logs").select("id").eq("organization_id", other.organizationId);
    expect(data).toEqual([]);
    await other.remove();
  });
});
