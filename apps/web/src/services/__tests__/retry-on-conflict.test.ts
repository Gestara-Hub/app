import { describe, expect, it } from "vitest";
import { apiError } from "@gestarahub/core/api-error";
import { retryOnConflict } from "@/lib/retry-on-conflict";

/** Sincronizacao dos modelos ao conectar cruzando com outra gravacao do espaco (10/12/2026). */
describe("retryOnConflict", () => {
  const conflict = () => apiError("CONFLICT", "Outra pessoa mudou esses dados agora.", { httpStatus: 409 });

  it("refaz depois de um conflito e devolve o resultado", async () => {
    let calls = 0;
    const result = await retryOnConflict(async () => {
      calls += 1;
      if (calls < 3) throw conflict();
      return "ok";
    }, [0, 0, 0]);
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("desiste depois das tentativas e devolve o conflito", async () => {
    let calls = 0;
    await expect(
      retryOnConflict(async () => {
        calls += 1;
        throw conflict();
      }, [0, 0]),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls).toBe(3);
  });

  it("outro erro não é refeito", async () => {
    let calls = 0;
    await expect(
      retryOnConflict(async () => {
        calls += 1;
        throw new Error("Meta fora do ar");
      }, [0, 0]),
    ).rejects.toThrow("Meta fora do ar");
    expect(calls).toBe(1);
  });
});
