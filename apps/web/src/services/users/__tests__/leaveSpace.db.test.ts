import { afterAll, describe, expect, it } from "vitest";
import { adminClient, createTestTenant, signInAs } from "@/test/db";
import { getLeaveSpaceInfoAction, leaveSpaceAction } from "../leaveSpaceActions";

/** "Remover meu acesso" (doc product/24 §8.2): quem pode, e a palavra de confirmacao. */
const tenant = await createTestTenant({ name: "Espaço do acesso" });

afterAll(async () => {
  await tenant.remove();
});

describe("remover meu acesso", () => {
  it("único proprietário não pode; a ação também recusa", async () => {
    await signInAs(tenant.owner);
    expect((await getLeaveSpaceInfoAction()).blockedReason).toMatch(/único proprietário/);
    await expect(leaveSpaceAction("REMOVER")).resolves.toMatchObject({ ok: false });
  });

  it("atendente pode, mas só com a palavra certa", async () => {
    const attendant = await tenant.addUser("attendant");
    await signInAs(attendant);
    expect((await getLeaveSpaceInfoAction()).blockedReason).toBeUndefined();
    await expect(leaveSpaceAction("sair")).resolves.toEqual({ ok: false, message: "Digite REMOVER para confirmar." });

    const { data } = await adminClient()
      .from("users")
      .select("status")
      .eq("organization_id", tenant.organizationId)
      .eq("profile", "attendant")
      .single();
    expect(data?.status).toBe("active");
  });

  it("com outro proprietário ativo, o dono pode", async () => {
    await tenant.addUser("owner");
    await signInAs(tenant.owner);
    expect((await getLeaveSpaceInfoAction()).blockedReason).toBeUndefined();
  });
});
