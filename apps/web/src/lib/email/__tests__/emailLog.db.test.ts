import { afterAll, describe, expect, it, vi } from "vitest";

/** Registro dos envios (doc technical/34) no banco local, com o SES de mentira. */
const ses = vi.hoisted(() => ({ result: { ok: true, messageId: "ses-1" } as { ok: boolean; messageId?: string; status?: number; error?: string } }));
vi.mock("@gestarahub/core/ses", async (original) => ({
  ...(await original<typeof import("@gestarahub/core/ses")>()),
  sesCredentialsFromEnv: () => ({ accessKeyId: "x", secretAccessKey: "x", region: "us-east-2" }),
  sendSesEmail: async () => ses.result,
}));

import { adminClient, createTestTenant } from "@/test/db";
import { runWithErrorScope, setErrorScope } from "@/lib/log/server-sink";
import { sendPasswordResetEmail, sendPlanNoticeEmail, sendTwoFactorCodeEmail } from "../ses";

const tenant = await createTestTenant({ name: "Espaço dos e-mails" });
const admin = adminClient();
const to = `registro-${Date.now()}@gestarahub.test`;
const rows = async (kind: string) => (await admin.from("email_log").select("*").eq("to_email", to).eq("kind", kind)).data ?? [];

afterAll(async () => {
  await admin.from("email_log").delete().eq("to_email", to);
  await tenant.remove();
});

describe("registro dos envios", () => {
  it("aviso de rotina: grava tipo, assunto, espaço e id do SES", async () => {
    await sendPlanNoticeEmail({ organizationId: tenant.organizationId, toEmail: to, toName: "Ana", title: "Aviso", text: "Texto do aviso.", actionLabel: "Abrir", actionUrl: "https://x.test" });
    expect(await rows("plan_notice")).toMatchObject([{ organization_id: tenant.organizationId, subject: "Aviso", status: "sent", ses_message_id: "ses-1", source: "app", error: null }]);
  });

  it("código: o espaço vem da sessão e o código não fica gravado", async () => {
    await runWithErrorScope(async () => {
      setErrorScope({ organizationId: tenant.organizationId });
      await sendTwoFactorCodeEmail({ toEmail: to, toName: "Ana", code: "918273" });
    });
    const saved = await rows("access_code");
    expect(saved).toMatchObject([{ organization_id: tenant.organizationId }]);
    expect(JSON.stringify(saved)).not.toContain("918273");
  });

  it("falha do SES: fica como falhou, com o motivo e sem o link", async () => {
    ses.result = { ok: false, status: 400, error: "Endereço recusado" };
    await sendPasswordResetEmail({ toEmail: to, toName: "Ana", resetUrl: "https://x.test/reset?token=segredo" });
    const saved = await rows("password_reset");
    expect(saved).toMatchObject([{ organization_id: null, status: "failed", error: "400: Endereço recusado", ses_message_id: null }]);
    expect(JSON.stringify(saved)).not.toContain("segredo");
  });
});
