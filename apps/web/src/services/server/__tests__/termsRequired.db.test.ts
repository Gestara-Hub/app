import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";

/**
 * Termos no servidor (22/12/2026): contas de teste criaram alunos e enviaram
 * arquivos chamando as actions direto, sem aceitar os Termos (a modal so
 * esconde a tela). Sem o aceite na versao em vigor: action recusada, leitura
 * pela rota /api/svc liberada e gravacao por ela recusada.
 */
const headerState = { action: false };
vi.mock("next/headers", () => ({
  headers: async () => new Headers(headerState.action ? { "next-action": "abc123" } : {}),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
}));

const admin = adminClient();
let tenant: TestTenant;

beforeEach(async () => {
  tenant = await createTestTenant();
  await admin.from("users").update({ terms_accepted_at: null, terms_version: null }).eq("id", tenant.owner.id).throwOnError();
  headerState.action = false;
});

afterEach(async () => {
  await tenant.remove();
});

describe("Termos não aceitos", () => {
  it("action é recusada; leitura passa; gravação pela rota de leituras é recusada", async () => {
    const { serviceAction } = await import("@/services/world/serviceActions");
    const { runServiceMethod } = await import("@/services/world/serviceRunner");

    headerState.action = true;
    const viaAction = await serviceAction("clients.create", [{ name: "Aluno Teste", phone: "11988887777", status: "active" }]);
    expect(viaAction).toMatchObject({ ok: false, error: { message: "Aceite os Termos de uso para continuar." } });

    headerState.action = false;
    expect(await runServiceMethod("clients.list", [])).toMatchObject({ ok: true });
    const viaRead = await runServiceMethod("clients.create", [{ name: "Aluno Teste", phone: "11988887777", status: "active" }]);
    expect(viaRead).toMatchObject({ ok: false, error: { message: "Aceite os Termos de uso para continuar." } });

    const { count } = await admin.from("clients").select("id", { count: "exact", head: true }).eq("organization_id", tenant.organizationId);
    expect(count).toBe(0);
  });

  it("versão antiga dos Termos também não grava; a atual grava", async () => {
    const { serviceAction } = await import("@/services/world/serviceActions");
    const { CURRENT_PLATFORM_TERMS_VERSION } = await import("@gestarahub/contracts");
    headerState.action = true;
    await admin.from("users").update({ terms_accepted_at: new Date().toISOString(), terms_version: "v0-antiga" }).eq("id", tenant.owner.id).throwOnError();
    expect(await serviceAction("clients.create", [{ name: "Aluno", phone: "11988887777", status: "active" }])).toMatchObject({ ok: false });
    await admin.from("users").update({ terms_version: CURRENT_PLATFORM_TERMS_VERSION }).eq("id", tenant.owner.id).throwOnError();
    expect(await serviceAction("clients.create", [{ name: "Aluno", phone: "11988887777", status: "active" }])).toMatchObject({ ok: true });
  });
});
