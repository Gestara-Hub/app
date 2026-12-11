import { beforeEach, describe, expect, it } from "vitest";
import { store } from "@/mocks/store";
import { communicationService } from "@/services/communication";
import { remindersService } from "@/services/communication/remindersService";
import { createStudent, resetAcademy } from "@/test/academy";

// 10/12/2026: boas-vindas recusada pela Meta aparecia "Boas-vindas enviadas
// hoje" nos Lembretes. Mensagem que falhou nao tira o lembrete.
describe("lembretes ignoram mensagem que falhou", () => {
  beforeEach(() => resetAcademy());

  it("so a mensagem que saiu conta como feita", async () => {
    const student = await createStudent("Jéssica Teste");
    const log = await communicationService.registerAssistedMessage({
      recipientName: student.name,
      recipientPhone: "5511977770000",
      content: "Boas-vindas!",
      trigger: "welcome_student",
      clientId: student.id,
    });
    const stored = store.messageLogs.find((l) => l.id === log.id)!;

    stored.status = "failed";
    const failed = await remindersService.getReminderSources();
    expect(failed.logs.some((l) => l.clientId === student.id)).toBe(false);

    stored.status = "opened";
    const opened = await remindersService.getReminderSources();
    expect(opened.logs.some((l) => l.clientId === student.id && l.trigger === "welcome_student")).toBe(true);
  });
});
