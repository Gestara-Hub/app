import { describe, expect, it } from "vitest";
import { isDeniedRequest } from "../denied-request";

describe("pedido recusado de propósito não vira erro", () => {
  it("sessão vencida e sem permissão, como objeto ou como JSON na mensagem", () => {
    expect(isDeniedRequest({ code: "FORBIDDEN", message: "Sua sessão expirou. Entre de novo.", httpStatus: 401 })).toBe(true);
    expect(isDeniedRequest(new Error('{"code":"FORBIDDEN","message":"Você não tem permissão para esta ação.","httpStatus":403}'))).toBe(true);
  });

  it("o resto continua sendo erro", () => {
    expect(isDeniedRequest({ code: "VALIDATION", message: "Escreva a mensagem.", httpStatus: 422 })).toBe(false);
    expect(isDeniedRequest(new Error("Cannot read properties of undefined (reading 'trim')"))).toBe(false);
    expect(isDeniedRequest(new Error("{não é json"))).toBe(false);
  });
});
