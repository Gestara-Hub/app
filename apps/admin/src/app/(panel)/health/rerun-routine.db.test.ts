import { afterAll, describe, expect, it } from "vitest";
import { panelSql } from "@/test/local";

/**
 * "Rodar de novo" (19/12/2026): o papel do painel chama a funcao, que so aceita
 * as rotinas da tela Saude. As rotinas de verdade nao sao chamadas aqui (o
 * Vault local pode apontar para o app rodando).
 */
const panel = panelSql();
afterAll(() => panel.end());

describe("rodar uma rotina de novo", () => {
  it("o painel pode chamar, mas só as rotinas conhecidas", async () => {
    await expect(panel`select platform.rerun_routine('cron.qualquer')`).rejects.toThrow(/Rotina desconhecida/);
  });
});
