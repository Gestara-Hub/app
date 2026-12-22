import { describe, expect, it } from "vitest";
import { quickActionFor } from "../help-actions";

/** "Cadastrar" direto da busca da Ajuda (doc technical/26 18.2, 20/12/2026). */
describe("quickActionFor", () => {
  it("verbo, tipo e nome viram o cadastro já com o nome", () => {
    expect(quickActionFor("novo aluno maria da silva")).toEqual({ kind: "student", name: "Maria da Silva", route: "/clients", label: "Cadastrar aluno" });
    expect(quickActionFor("Cadastrar a aluna Ana Souza")?.name).toBe("Ana Souza");
    expect(quickActionFor("criar turma Judô Kids")).toMatchObject({ kind: "class", name: "Judô Kids", route: "/classes" });
    expect(quickActionFor("novo seminário de verão 2027")).toMatchObject({ kind: "event", name: "Seminário de Verão 2027" });
    expect(quickActionFor("criar seminário")).toBeNull();
    expect(quickActionFor("novo evento chamado Aulão de Natal")).toMatchObject({ kind: "event", name: "Aulão de Natal" });
  });

  it("dúvida ou busca sem nome não vira atalho", () => {
    expect(quickActionFor("cadastrar um aluno")).toBeNull();
    expect(quickActionFor("novo aluno como faço?")).toBeNull();
    expect(quickActionFor("novo aluno como cadastrar")).toBeNull();
    expect(quickActionFor("como cadastrar aluno novo")).toBeNull();
    expect(quickActionFor("marcar cobrança como paga")).toBeNull();
    expect(quickActionFor("novo plano mensal")).toBeNull();
  });
});
