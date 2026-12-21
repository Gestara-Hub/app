import { afterAll, describe, expect, it } from "vitest";
import { adminClient, createTestTenant, signInAs } from "@/test/db";
import { inactivateUserInDb, updateUserInDb } from "../userRecordsActions";
import { SELF_STATUS_CHANGE_ERROR } from "../userActionsShared";

/**
 * Ninguém se inativa nem muda o próprio perfil, e o espaço não fica sem
 * proprietário ativo (21/12/2026): a tela já travava, a ação chamada direto não.
 */
const tenant = await createTestTenant({ name: "Espaço do dono" });

afterAll(async () => {
  await tenant.remove();
});

async function statusOf(id: string): Promise<string> {
  const { data } = await adminClient().from("users").select("status").eq("id", id).single();
  return String(data?.status);
}

describe("situação e perfil do proprietário", () => {
  it("o dono não se inativa nem se rebaixa, por nenhuma das duas ações", async () => {
    await signInAs(tenant.owner);
    const id = tenant.owner.id;
    expect(await inactivateUserInDb(tenant.organizationId, id)).toEqual({ success: false, error: SELF_STATUS_CHANGE_ERROR });
    expect(await updateUserInDb(tenant.organizationId, id, { status: "inactive" })).toEqual({ success: false, error: SELF_STATUS_CHANGE_ERROR });
    expect(await updateUserInDb(tenant.organizationId, id, { profile: "attendant" })).toEqual({ success: false, error: SELF_STATUS_CHANGE_ERROR });
    expect(await statusOf(id)).toBe("active");
  });

  it("o gerente não se inativa", async () => {
    const manager = await tenant.addUser("manager");
    await signInAs(manager);
    expect(await inactivateUserInDb(tenant.organizationId, manager.id)).toEqual({ success: false, error: SELF_STATUS_CHANGE_ERROR });
    expect(await statusOf(manager.id)).toBe("active");
  });

  it("com outro dono ativo, um dono inativa o outro; o último que sobra fica", async () => {
    const second = await tenant.addUser("owner");
    await signInAs(second);
    expect(await inactivateUserInDb(tenant.organizationId, tenant.owner.id)).toEqual({ success: true });
    expect(await statusOf(tenant.owner.id)).toBe("inactive");
    // O único dono ativo agora é quem está logado: a regra de si mesmo segura.
    expect(await updateUserInDb(tenant.organizationId, second.id, { status: "inactive" })).toEqual({ success: false, error: SELF_STATUS_CHANGE_ERROR });
  });
});
