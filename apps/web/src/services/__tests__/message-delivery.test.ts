import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Entrega da fila (doc technical/07 §1.1 e §3.3): sai pelo numero do proprio
 * espaco, por modelo aprovado quando o registro tem um, e a falha da Meta vira
 * um motivo em portugues no Historico. Meta e banco falsos.
 */
const db = vi.hoisted(() => ({
  updates: [] as Array<Record<string, unknown>>,
  calls: [] as Array<{ table: string; values: Record<string, unknown>; eqs: Record<string, unknown> }>,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => {
        const call = { table, values, eqs: {} as Record<string, unknown> };
        if (table === "message_logs") db.updates.push(values);
        db.calls.push(call);
        const chain = {
          eq: (column: string, value: unknown) => {
            call.eqs[column] = value;
            return chain;
          },
          then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
        };
        return chain;
      },
    }),
  }),
}));

type Modules = {
  deliver: typeof import("@/services/communication/messageDelivery").deliverQueuedMessage;
  setGateway: typeof import("@/services/communication/whatsappCredentialsGateway").setWhatsAppCredentialsGateway;
};
let m: Modules;

beforeAll(async () => {
  // O setup dos testes ja carregou os modulos com o banco real: carrega de novo, com o falso.
  vi.resetModules();
  const delivery = await import("@/services/communication/messageDelivery");
  const gateway = await import("@/services/communication/whatsappCredentialsGateway");
  m = { deliver: delivery.deliverQueuedMessage, setGateway: gateway.setWhatsAppCredentialsGateway };
});

let requests: Array<{ url: string; body: Record<string, unknown> }> = [];
let reply: { status: number; data: unknown } = { status: 200, data: { messages: [{ id: "wamid.1" }] } };
/** Respostas em ordem, antes da `reply` (que vale para o resto). */
let replies: Array<{ status: number; data: unknown }> = [];

beforeEach(() => {
  db.updates = [];
  db.calls = [];
  requests = [];
  replies = [];
  reply = { status: 200, data: { messages: [{ id: "wamid.1" }] } };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      requests.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
      const next = replies.shift() ?? reply;
      return new Response(JSON.stringify(next.data), { status: next.status });
    }),
  );
  m.setGateway({
    connect: vi.fn(),
    disconnect: vi.fn(),
    syncTemplates: vi.fn(async () => undefined),
    fetchHealth: vi.fn(async () => null),
    refreshHealth: vi.fn(async () => null),
    configFor: vi.fn(async (org: string) =>
      org === "org_1" ? { apiToken: "space-token", phoneNumberId: "1111111111", businessAccountId: "2222222222" } : null,
    ),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  m.setGateway(null);
});

const job = {
  logId: "log-1",
  organizationId: "org_1",
  phone: "5511977770000",
  content: "Olá, Maria!",
};

describe("entrega da fila", () => {
  it("com modelo: envia o modelo pelo numero do espaco, com as variaveis em ordem", async () => {
    await m.deliver({ ...job, template: { name: "welcome_student", language: "pt_BR", params: ["Maria", "Academia"] } });
    expect(requests[0]!.url).toContain("/1111111111/messages");
    expect(requests[0]!.body).toMatchObject({
      type: "template",
      template: {
        name: "welcome_student",
        language: { code: "pt_BR" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Maria" }, { type: "text", text: "Academia" }] }],
      },
    });
    expect(db.updates[0]).toMatchObject({ id: "wamid.1", status: "sent" });
  });

  it("sem modelo: texto livre", async () => {
    await m.deliver(job);
    expect(requests[0]!.body).toMatchObject({ type: "text", text: { body: "Olá, Maria!" } });
  });

  it("fora da janela de 24 horas: falha com o motivo em portugues", async () => {
    reply = { status: 400, data: { error: { message: "Re-engagement message", code: 131047 } } };
    await m.deliver(job);
    expect(db.updates[0]).toEqual({
      status: "failed",
      error_reason: "Fora da janela de 24 horas: esta mensagem precisa de um modelo aprovado no WhatsApp.",
    });
  });

  it("espaco sem o WhatsApp conectado nao envia pelo numero de outro", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      await m.deliver({ ...job, organizationId: "org_sem" });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(requests).toHaveLength(0);
    expect(db.updates[0]).toMatchObject({ status: "failed" });
  });

  it("modelo aceito pela Meta deixa de estar Em analise (o aviso de aprovacao pode nao ter chegado)", async () => {
    await m.deliver({ ...job, template: { name: "welcome_student", language: "pt_BR", params: ["Maria", "Academia"] } });
    const approve = db.calls.find((c) => c.table === "message_templates");
    expect(approve).toMatchObject({
      values: { meta_status: "APPROVED", meta_rejection_reason: null },
      eqs: { organization_id: "org_1", meta_template_name: "welcome_student", meta_status: "PENDING" },
    });
  });

  it("sem modelo ou com recusa da Meta, a situacao do modelo nao muda", async () => {
    await m.deliver(job);
    reply = { status: 400, data: { error: { code: 132001, message: "Template name does not exist" } } };
    await m.deliver({ ...job, template: { name: "welcome_student", language: "pt_BR", params: [] } });
    expect(db.calls.some((c) => c.table === "message_templates")).toBe(false);
  });

  it("modelo recusado (em analise): sai como texto livre com o link do botao, na janela de 24 horas", async () => {
    replies = [{ status: 400, data: { error: { code: 132001, message: "Template not approved" } } }];
    const freeText = "Oi, Ana. Lembrete.\n\nVeja a cobrança: https://app.test/p/c/chg-1";
    await m.deliver({
      ...job,
      content: "Oi, Ana. Lembrete.",
      freeText,
      template: { name: "billing_due_date_v5", language: "pt_BR", params: ["Ana"], buttonUrlSuffix: "c/chg-1" },
    });
    expect(requests).toHaveLength(2);
    expect(requests[0]!.body).toMatchObject({ type: "template" });
    expect(requests[1]!.body).toMatchObject({ type: "text", text: { body: freeText } });
    expect(db.updates[0]).toMatchObject({ status: "sent", meta_template: null, content: freeText });
    expect(db.calls.some((c) => c.table === "message_templates")).toBe(false);
  });

  it("modelo recusado e fora da janela: falha com o motivo do texto livre", async () => {
    replies = [{ status: 400, data: { error: { code: 132001, message: "Template not approved" } } }];
    reply = { status: 400, data: { error: { message: "Re-engagement message", code: 131047 } } };
    await m.deliver({ ...job, template: { name: "welcome_student_v5", language: "pt_BR", params: ["Maria"] } });
    expect(requests).toHaveLength(2);
    expect(db.updates[0]).toMatchObject({ status: "failed", error_reason: expect.stringContaining("24 horas") });
  });
});
