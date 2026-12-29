import { describe, expect, it } from "vitest";
import {
  LEGACY_META_NAMES,
  MASTER_TEMPLATES,
  masterContent,
  masterParams,
  paymentButtonBase,
  paymentButtonSuffix,
} from "../master-templates";
import { fillMessage } from "../format";

// Modelos mestres (doc technical/07 §1.7): um texto por aviso, igual em todo espaco.

describe("modelos mestres do WhatsApp", () => {
  it("todos com texto próprio (10/12/2026); cobrança e pagamento recebido com botão de link", () => {
    const withButton = Object.values(MASTER_TEMPLATES).filter((t) => t!.button).map((t) => t!.trigger).sort();
    expect(withButton).toEqual([
      "billing_after_due",
      "billing_before_due",
      "billing_critical",
      "billing_due_date",
      "charge_reminder",
      "payment_received",
      "satisfaction_survey",
    ]);
    for (const t of Object.values(MASTER_TEMPLATES)) {
      expect(t!.library).toBeUndefined();
      expect(t!.metaName).toBe(`${t!.trigger}_v5`);
      // Botao de cobranca e de pagamento: utilidade. A pesquisa de satisfacao e marketing na Meta.
      if (t!.button) expect(t!.category).toBe(t!.trigger === "satisfaction_survey" ? "MARKETING" : "UTILITY");
      expect(t!.body.match(/\{\{\d+\}\}/g)?.length ?? 0).toBe(t!.params.length);
      // A Meta recusa modelo que começa ou termina com variável.
      expect(t!.body.trim()).not.toMatch(/^\{\{|\}\}$/);
    }
    expect(MASTER_TEMPLATES.billing_due_date!.button?.label).toBe("Ver cobrança");
    expect(MASTER_TEMPLATES.payment_received!.button?.label).toBe("Ver pagamento");
    // Some na sincronizacao: sem versão e a v2 (biblioteca).
    expect(LEGACY_META_NAMES).toContain("billing_due_date");
    expect(LEGACY_META_NAMES).toContain("billing_due_date_v2");
    // As versoes anteriores saem; a atual, nao.
    expect(LEGACY_META_NAMES).toContain("charge_reminder_v4");
    expect(LEGACY_META_NAMES).toContain("billing_due_date_v3");
    expect(LEGACY_META_NAMES).not.toContain("charge_reminder_v5");
    // Assunto nunca e so variavel: a Meta trata como marketing (charge_reminder_v3, 10/12/2026).
    expect(MASTER_TEMPLATES.charge_reminder!.body).not.toContain("{referencia}");
    expect(Object.keys(MASTER_TEMPLATES)).toHaveLength(18);
  });

  it("nenhum artigo antes de variável: o gênero do nome do espaço é desconhecido (v5)", () => {
    for (const t of Object.values(MASTER_TEMPLATES)) {
      expect(masterContent(t!)).not.toMatch(/\b(da|do|na|no|à|ao|a|o|das|dos|nas|nos) \{(?!referencia\})/i);
    }
  });

  it("nenhum texto fala em treino, tatame ou no bordão de lutas", () => {
    for (const t of Object.values(MASTER_TEMPLATES)) {
      expect(masterContent(t!)).not.toMatch(/treino|tatame|🥋|Boas aulas/i);
    }
  });

  it("valores sem espaço duro nem quebra de linha; variável vazia, sem envio", () => {
    const before = MASTER_TEMPLATES.billing_before_due!;
    expect(masterParams(before, { aluno: "Ana", empresa: "Dojo\nForte", valor: "R$ 150,00", vencimento: "21/11/2026" })).toEqual([
      "Ana",
      "Dojo Forte",
      "R$ 150,00",
      "21/11/2026",
    ]);
    expect(masterParams(before, { aluno: "Ana", empresa: "Dojo", valor: "", vencimento: "21/11/2026" })).toBeNull();
  });

  it("texto do espaço: com o link no fim (assistido e texto livre); sem link, a linha sai", () => {
    const content = masterContent(MASTER_TEMPLATES.billing_before_due!);
    expect(content).toBe(
      "Oi, {aluno}! Aqui é da equipe {empresa}. Passando para lembrar que a mensalidade de {valor} vence em {vencimento}. Se já pagou, desconsidere esta mensagem.\n\nVeja a cobrança: {link_pagamento}",
    );
    const filled = fillMessage(content, { aluno: "Ana", empresa: "X", valor: "R$ 1,00", vencimento: "01/12/2026" });
    expect(filled).not.toContain("Veja a cobrança");
    expect(masterContent(MASTER_TEMPLATES.payment_received!).endsWith("\n\nVeja o pagamento: {link_pagamento}")).toBe(true);
    expect(masterContent(MASTER_TEMPLATES.welcome_student!)).not.toContain("{link_pagamento}");
  });

  it("botão: final depois de /p/; base do site em endereço local", () => {
    expect(paymentButtonSuffix("https://gestarahub.com.br/p/c/chg-1")).toBe("c/chg-1");
    expect(paymentButtonSuffix("https://localhost:3200/p/ABC123")).toBe("ABC123");
    expect(paymentButtonSuffix("https://parceiro.test/pagar")).toBeNull();
    expect(paymentButtonSuffix(undefined)).toBeNull();
    expect(paymentButtonBase("https://gestarahub.com.br/")).toBe("https://gestarahub.com.br/p/");
    expect(paymentButtonBase("https://localhost:3200")).toBe("https://gestarahub.com.br/p/");
    expect(paymentButtonBase(undefined)).toBe("https://gestarahub.com.br/p/");
  });
});
