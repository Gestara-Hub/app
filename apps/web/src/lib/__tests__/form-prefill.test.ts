import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setFormPrefill, takeFormPrefill } from "@/lib/form-prefill";

/** Formulario aberto ja preenchido pela Ajuda (doc technical/26 18.2, 20/12/2026). */
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("form prefill", () => {
  it("o formulário certo leva o valor uma vez só", () => {
    setFormPrefill("student", { name: "Ana Souza" }, 1_000);
    expect(takeFormPrefill("class", 2_000)).toBeUndefined();
    expect(takeFormPrefill("student", 2_000)).toEqual({ name: "Ana Souza" });
    expect(takeFormPrefill("student", 3_000)).toBeUndefined();
  });

  it("valor esquecido por mais de 5 minutos não preenche", () => {
    setFormPrefill("event", { name: "Aulão" }, 0);
    expect(takeFormPrefill("event", 5 * 60_000 + 1)).toBeUndefined();
  });
});
