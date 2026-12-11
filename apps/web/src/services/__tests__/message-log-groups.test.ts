import { beforeEach, describe, expect, it } from "vitest";
import type { SendMessagePayload } from "@gestarahub/contracts";
import { communicationService } from "@/services/communication";
import { messageFailureText, metaReasonForCode } from "@/lib/whatsapp/meta-error-text";
import { resetAcademy } from "@/test/academy";

/** Historico agrupado por aluno (doc product/25, 10/12/2026). */
function message(overrides: Partial<SendMessagePayload> = {}): SendMessagePayload {
  return {
    recipientName: "Ana",
    recipientPhone: "11999990000",
    content: "Oi",
    ...overrides,
  };
}

describe("histórico agrupado por aluno", () => {
  beforeEach(() => resetAcademy());

  it("um grupo por aluno, outro por telefone sem aluno, mais recente primeiro", async () => {
    await communicationService.registerAssistedMessage(message({ clientId: "cli-1" }));
    await communicationService.registerAssistedMessage(message({ clientId: "cli-1", recipientPhone: "11988887777" }));
    await communicationService.registerAssistedMessage(message({ recipientName: "Contato", recipientPhone: "21911112222" }));

    const page = await communicationService.listLogGroupsPaginated({ page: 1, pageSize: 25 });
    expect(page.total).toBe(2);
    expect(page.totalMessages).toBe(3);
    const ana = page.items.find((g) => g.clientId === "cli-1");
    expect(ana).toMatchObject({ messageCount: 2, failedCount: 0, key: "client:cli-1" });
    const loose = page.items.find((g) => !g.clientId);
    expect(loose).toMatchObject({ unlinkedPhone: "5521911112222", messageCount: 1, key: "phone:5521911112222" });

    const looseLogs = await communicationService.listLogsPaginated({ unlinkedPhone: "5521911112222" });
    expect(looseLogs.items.map((l) => l.recipientName)).toEqual(["Contato"]);
  });

  it("filtros valem para os grupos e para a contagem", async () => {
    await communicationService.registerAssistedMessage(message({ clientId: "cli-1" }));
    await communicationService.registerAssistedMessage(message({ clientId: "cli-2", recipientName: "Bruno" }));
    const page = await communicationService.listLogGroupsPaginated({ search: "bru" });
    expect(page.items.map((g) => g.recipientName)).toEqual(["Bruno"]);
    expect(page.totalMessages).toBe(1);
    expect((await communicationService.listLogGroupsPaginated({ status: "failed" })).total).toBe(0);
  });
});

describe("motivo da falha em português", () => {
  it("registro antigo com o texto cru da Meta vira texto curto, com o original como detalhe", () => {
    const raw =
      "O WhatsApp recusou o envio (código 131037): (#131037) WhatsApp provided number needs display name approval before message can be sent.";
    expect(messageFailureText(raw)).toEqual({
      text: "O nome do número ainda não foi aprovado pela Meta. Reenvie depois da aprovação.",
      detail: raw,
    });
  });

  it("texto já em português fica como está; sem motivo, nada", () => {
    const pt = metaReasonForCode(131047);
    expect(messageFailureText(pt)).toEqual({ text: pt });
    expect(messageFailureText(undefined)).toBeNull();
  });

  it("código desconhecido mantém o código e o texto da Meta", () => {
    expect(metaReasonForCode(999999, "Something")).toBe("O WhatsApp recusou o envio (código 999999): Something");
  });
});
