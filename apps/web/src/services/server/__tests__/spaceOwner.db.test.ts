import { afterAll, describe, expect, it } from "vitest";
import { GET as exportSpace } from "@/app/api/space-export/route";
import { cancelSpaceDeletionAction } from "@/services/settings/spaceDeletionActions";
import { adminClient, createTestTenant, signInAs } from "@/test/db";
import { requireSpaceOwner } from "../tenant";

/**
 * "Baixar dados" e "Desfazer exclusão" (doc product/24 §8.3) com a sessao real
 * do dono: a leitura nao pode pedir coluna que o usuario logado nao le (as
 * `deletion_*` derrubavam as duas com "Sua sessão expirou", 15/12/2026).
 */
const tenant = await createTestTenant({ name: "Espaço da exclusão" });
const admin = adminClient();

afterAll(async () => {
  await tenant.remove();
});

describe("dono do espaço na exclusão", () => {
  it("espaço ativo: o dono baixa os dados do próprio espaço", async () => {
    await signInAs(tenant.owner);
    await expect(requireSpaceOwner()).resolves.toMatchObject({ organizationId: tenant.organizationId, organizationStatus: "active" });

    const response = await exportSpace();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("dados-do-espaco-");
    expect(await response.text()).toContain(tenant.organizationId);
  });

  it("exclusão agendada: o dono baixa os dados e desfaz", async () => {
    await signInAs(tenant.owner);
    const now = new Date().toISOString();
    await admin
      .from("organizations")
      .update({ status: "deletion_scheduled", deletion_requested_at: now, deletion_purge_after: now })
      .eq("id", tenant.organizationId);

    expect((await exportSpace()).status).toBe(200);
    await expect(cancelSpaceDeletionAction()).resolves.toEqual({ success: true });

    const { data } = await admin.from("organizations").select("status, deletion_purge_after").eq("id", tenant.organizationId).single();
    expect(data).toEqual({ status: "active", deletion_purge_after: null });
  });
});
