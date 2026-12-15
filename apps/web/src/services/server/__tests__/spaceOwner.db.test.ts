import { afterAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/space-export/route";
import { cancelSpaceDeletionAction } from "@/services/settings/spaceDeletionActions";
import { adminClient, createTestTenant, signInAs } from "@/test/db";
import { requireSpaceOwner } from "../tenant";
import { issueEmailCode, type EmailCodePurpose } from "../twoFactor";

/**
 * "Baixar dados" e "Desfazer exclusão" (doc product/24 §8.3) com a sessao real
 * do dono: a leitura nao pode pedir coluna que o usuario logado nao le (as
 * `deletion_*` derrubavam as duas com "Sua sessão expirou", 15/12/2026).
 */
const tenant = await createTestTenant({ name: "Espaço da exclusão" });
const admin = adminClient();

function exportSpace(body: unknown) {
  return POST(new Request("http://localhost/api/space-export", { method: "POST", body: JSON.stringify(body) }));
}

/** Codigo do e-mail, sem mandar o e-mail. */
async function emailCode(purpose: EmailCodePurpose) {
  const { data } = await admin.from("users").select("auth_user_id").eq("id", tenant.owner.id).single();
  // Sem a espera de 60 s entre envios.
  await admin.from("two_factor_email_codes").delete().eq("auth_user_id", data!.auth_user_id).eq("purpose", purpose);
  const issued = await issueEmailCode(admin, String(data!.auth_user_id), purpose);
  if (!issued.ok) throw new Error(`Código de teste: ${issued.reason}`);
  return { method: "email", code: issued.code };
}

afterAll(async () => {
  await tenant.remove();
});

describe("dono do espaço na exclusão", () => {
  it("espaço ativo: o dono baixa os dados do próprio espaço", async () => {
    await signInAs(tenant.owner);
    await expect(requireSpaceOwner()).resolves.toMatchObject({ organizationId: tenant.organizationId, organizationStatus: "active" });

    const response = await exportSpace(await emailCode("space_export"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("dados-do-espaco-");
    expect(await response.text()).toContain(tenant.organizationId);
  });

  it("sem código, com código errado ou com código de saque, não baixa", async () => {
    await signInAs(tenant.owner);
    for (const body of [null, { method: "email", code: "12ab" }, await emailCode("money_out")]) {
      const response = await exportSpace(body);
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain(tenant.organizationId);
    }
  });

  it("exclusão agendada: o dono baixa os dados e desfaz", async () => {
    await signInAs(tenant.owner);
    const now = new Date().toISOString();
    await admin
      .from("organizations")
      .update({ status: "deletion_scheduled", deletion_requested_at: now, deletion_purge_after: now })
      .eq("id", tenant.organizationId);

    expect((await exportSpace(await emailCode("space_export"))).status).toBe(200);
    await expect(cancelSpaceDeletionAction()).resolves.toEqual({ success: true });

    const { data } = await admin.from("organizations").select("status, deletion_purge_after").eq("id", tenant.organizationId).single();
    expect(data).toEqual({ status: "active", deletion_purge_after: null });
  });
});
