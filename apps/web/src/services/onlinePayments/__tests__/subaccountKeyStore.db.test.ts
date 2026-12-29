import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminClient, createTestTenant, ownerSql, signInAs, type TestTenant } from "@/test/db";
import { readSubaccountKey, readSubaccountKeys, saveSubaccountKey } from "../subaccountKeyStore";

/**
 * Chave da subconta no Vault (28/12/2026, migracao 143, etapa 1): a coluna
 * segue gravada e o gatilho mantem o Vault igual, inclusive ao encerrar.
 */

const admin = adminClient();
let tenant: TestTenant;
let sql: Awaited<ReturnType<typeof ownerSql>>;

beforeEach(async () => {
  tenant = await createTestTenant();
  sql = await ownerSql();
});

afterEach(async () => {
  await sql.end();
  await tenant.remove();
});

async function stored() {
  const [row] = await sql`
    select c.api_key_secret_id::text as id, d.decrypted_secret as key, s.secret as cipher
      from public.gateway_credentials c
      join vault.secrets s on s.id = c.api_key_secret_id
      join vault.decrypted_secrets d on d.id = s.id
     where c.organization_id = ${tenant.organizationId}`;
  return row as { id: string; key: string; cipher: string } | undefined;
}

async function secretExists(id: string) {
  const [row] = await sql`select count(*)::int as n from vault.secrets where id = ${id}::uuid`;
  return row.n === 1;
}

async function source() {
  const { data } = await admin.rpc("gateway_api_keys_get", { p_organization_ids: [tenant.organizationId] });
  return (data as { source: string }[])[0]?.source;
}

describe("chave da subconta no cofre", () => {
  it("grava criptografada e lê do cofre", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    const row = await stored();
    expect(row?.key).toBe("chave-um");
    expect(row?.cipher).not.toContain("chave-um");
    expect(await source()).toBe("vault");
    expect(await readSubaccountKey(admin, tenant.organizationId)).toBe("chave-um");
  });

  it("trocar a chave atualiza o mesmo segredo", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    const before = await stored();
    await saveSubaccountKey(admin, tenant.organizationId, "chave-dois");
    const after = await stored();
    expect(after).toMatchObject({ id: before!.id, key: "chave-dois" });
    expect(await readSubaccountKey(admin, tenant.organizationId)).toBe("chave-dois");
  });

  it("apagar a chave (encerrar a conta, excluir de vez) apaga o segredo", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    const { id } = (await stored())!;
    await admin.from("organizations").update({ gateway_api_key: null }).eq("id", tenant.organizationId).throwOnError();
    expect(await stored()).toBeUndefined();
    expect(await secretExists(id)).toBe(false);
    expect(await readSubaccountKey(admin, tenant.organizationId)).toBeNull();
  });

  it("apagar o espaço apaga o segredo", async () => {
    const other = await createTestTenant();
    await saveSubaccountKey(admin, other.organizationId, "chave-outro");
    const [row] = await sql`select api_key_secret_id::text as id from public.gateway_credentials where organization_id = ${other.organizationId}`;
    await other.remove();
    expect(await secretExists(row.id)).toBe(false);
  });

  it("segredo faltando no cofre: usa a coluna de reserva", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    await sql`delete from public.gateway_credentials where organization_id = ${tenant.organizationId}`;
    expect(await source()).toBe("column");
    expect(await readSubaccountKey(admin, tenant.organizationId)).toBe("chave-um");
  });

  it("cofre diferente da coluna: vale a coluna", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    const { id } = (await stored())!;
    await sql`select vault.update_secret(${id}::uuid, 'chave-velha')`;
    expect(await source()).toBe("mismatch");
    expect(await readSubaccountKey(admin, tenant.organizationId)).toBe("chave-um");
  });

  it("função do cofre fora: lê a coluna", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    const broken = Object.create(admin) as typeof admin;
    broken.rpc = (async () => ({ data: null, error: { message: "indisponível" } })) as unknown as typeof admin.rpc;
    broken.from = admin.from.bind(admin) as typeof admin.from;
    expect(await readSubaccountKey(broken, tenant.organizationId)).toBe("chave-um");
  });

  it("vários espaços de uma vez: quem não tem chave fica de fora", async () => {
    const other = await createTestTenant();
    try {
      await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
      const keys = await readSubaccountKeys(admin, [tenant.organizationId, other.organizationId]);
      expect([...keys]).toEqual([[tenant.organizationId, "chave-um"]]);
    } finally {
      await other.remove();
    }
  });

  it("nem o dono lê a tabela ou chama as funções", async () => {
    await saveSubaccountKey(admin, tenant.organizationId, "chave-um");
    const client = await signInAs(tenant.owner);
    expect((await client.from("gateway_credentials").select("*")).error?.code).toBe("42501");
    expect((await client.rpc("gateway_api_keys_get", { p_organization_ids: [tenant.organizationId] })).error?.code).toBe("42501");
    expect(
      (await client.rpc("gateway_credentials_store", { p_organization_id: tenant.organizationId, p_api_key: "x" })).error?.code,
    ).toBe("42501");
  });
});
