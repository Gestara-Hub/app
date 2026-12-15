import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError, setErrorSink, type ErrorEntry } from "..";
import {
  isRejectedActionPayload,
  REJECTED_ACTION_PAYLOAD_EVENT,
  REJECTED_ACTION_PAYLOAD_MESSAGE,
  rejectedActionPayloadContext,
} from "../rejected-action-payload";

/** Conteudo de acao montado a mao por robo (15/12/2026): aviso numa linha so, e so sem login. */
describe("isRejectedActionPayload", () => {
  const probe = new Error("Invalid forward reference.");

  it("reconhece a recusa do React numa ação sem login", () => {
    expect(isRejectedActionPayload(probe, { headers: {} }, "action")).toBe(true);
    expect(isRejectedActionPayload(probe, { headers: { cookie: "ph_x=1; outro=2" } }, "action")).toBe(true);
  });

  it("registra a mesma recusa quando há sessão (pode ser defeito de verdade)", () => {
    expect(isRejectedActionPayload(probe, { headers: { cookie: "a=1; gestarahub_session=abc" } }, "action")).toBe(false);
  });

  it("registra outros erros e outras rotas", () => {
    expect(isRejectedActionPayload(new Error("boom"), { headers: {} }, "action")).toBe(false);
    expect(isRejectedActionPayload(probe, { headers: {} }, "render")).toBe(false);
  });

  afterEach(() => {
    setErrorSink(undefined);
    vi.restoreAllMocks();
  });

  it("todas as tentativas viram um aviso sem pilha com a mesma impressão digital", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const entries: ErrorEntry[] = [];
    setErrorSink(async (entry) => {
      entries.push(entry);
    });
    for (const [message, agent] of [
      ["Invalid forward reference.", "curl/8.4"],
      ["Invalid reference.", "Mozilla/5.0 scanner"],
    ]) {
      const request = { path: "/", method: "POST", headers: { "user-agent": agent } };
      await reportError(REJECTED_ACTION_PAYLOAD_EVENT, REJECTED_ACTION_PAYLOAD_MESSAGE, {
        level: "warn",
        context: rejectedActionPayloadContext(new Error(message), request),
      });
    }
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.level === "warn" && e.stack === undefined)).toBe(true);
    expect(entries[0].fingerprint).toBe(entries[1].fingerprint);
    expect(entries[1].context).toMatchObject({ path: "/", reactMessage: "Invalid reference.", userAgent: "Mozilla/5.0 scanner" });
  });
});
