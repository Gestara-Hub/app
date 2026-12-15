import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { processWhatsAppStatusUpdate } from "@/services/communication/whatsappWebhook";

/**
 * Aviso de status da Meta antes do registro ter o id dela (04/12/2026): o
 * envio troca o id do registro pelo `wamid` so depois da resposta da Meta, e a
 * falha de um texto fora da janela chega quase junto. O webhook tenta de novo.
 */

interface Row {
  id: string;
  organization_id: string;
  status: string;
  error_reason?: string | null;
}

/** Banco de mentira: so o que o webhook usa em `message_logs`. */
function fakeAdmin(rows: Row[], onSelect?: () => void): SupabaseClient {
  const from = () => {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Partial<Row> | null = null;
    const builder = {
      update(data: Partial<Row>) {
        patch = data;
        return builder;
      },
      select() {
        return builder;
      },
      eq(col: keyof Row, value: string) {
        filters.push((r) => r[col] === value);
        return builder;
      },
      in(col: keyof Row, values: string[]) {
        filters.push((r) => values.includes(String(r[col])));
        return builder;
      },
      lt() {
        return builder;
      },
      maybeSingle() {
        onSelect?.();
        const found = rows.find((r) => filters.every((f) => f(r)));
        return Promise.resolve({ data: found ?? null, error: null });
      },
      then(resolve: (v: { data: Row[]; error: null }) => unknown) {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (patch) for (const r of hit) Object.assign(r, patch);
        return Promise.resolve({ data: hit.map((r) => ({ id: r.id })) as Row[], error: null }).then(resolve);
      },
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient;
}

/** Horario da Meta em segundos: agora (aviso recente espera o registro). */
const NOW = String(Math.floor(Date.now() / 1000));

const FAILED = {
  id: "wamid.ABC",
  status: "failed" as const,
  timestamp: NOW,
  recipient_id: "559292280320",
  errors: [{ code: 131047, title: "Re-engagement message" }],
};

describe("webhook de status do WhatsApp", () => {
  it("aviso que chega antes do id da Meta é gravado na nova tentativa", async () => {
    const rows: Row[] = [{ id: "log-uuid", organization_id: "org-1", status: "queued" }];
    // O envio grava o wamid enquanto o webhook espera a primeira tentativa.
    const admin = fakeAdmin(rows, () => {
      rows[0].id = "wamid.ABC";
      rows[0].status = "sent";
    });

    await processWhatsAppStatusUpdate(FAILED, "org-1", admin, [0]);

    expect(rows[0].status).toBe("failed");
    expect(rows[0].error_reason).toBeTruthy();
  });

  it("registro que nunca aparece: desiste depois das tentativas", async () => {
    const rows: Row[] = [{ id: "outro", organization_id: "org-1", status: "sent" }];
    let checks = 0;
    await processWhatsAppStatusUpdate(FAILED, "org-1", fakeAdmin(rows, () => (checks += 1)), [0, 0]);
    expect(checks).toBe(3);
    expect(rows[0].status).toBe("sent");
  });

  it("aviso fora de ordem (entregue depois de lida) não espera nem volta a situação", async () => {
    const rows: Row[] = [{ id: "wamid.ABC", organization_id: "org-1", status: "read" }];
    let checks = 0;
    await processWhatsAppStatusUpdate(
      { id: "wamid.ABC", status: "delivered", timestamp: "1796415885", recipient_id: "559292280320" },
      "org-1",
      fakeAdmin(rows, () => (checks += 1)),
      [0, 0],
    );
    expect(checks).toBe(1);
    expect(rows[0].status).toBe("read");
  });

  it("aviso antigo de mensagem de fora do banco (outro ambiente) desiste sem esperar", async () => {
    const rows: Row[] = [{ id: "outro", organization_id: "org-1", status: "sent" }];
    let checks = 0;
    await processWhatsAppStatusUpdate(
      { ...FAILED, timestamp: String(Math.floor(Date.now() / 1000) - 3600) },
      "org-1",
      fakeAdmin(rows, () => (checks += 1)),
      [0, 0],
    );
    expect(checks).toBe(1);
    expect(rows[0].status).toBe("sent");
  });
});
