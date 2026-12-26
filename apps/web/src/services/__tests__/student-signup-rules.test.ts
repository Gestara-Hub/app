import { describe, expect, it } from "vitest";
import type { PublicStudentSignupInput } from "@gestarahub/contracts";
import { STUDENT_SIGNUP_MAX_STUDENTS, newSignupCode, planStudentSignup } from "@/services/clients/studentSignupRules";

const TODAY = "2026-12-26";
// CPF de teste (digitos validos), nao e de ninguem.
const CPF = "52998224725";

function input(over: Partial<PublicStudentSignupInput> = {}): PublicStudentSignupInput {
  return {
    code: "abc",
    who: "self",
    adult: { name: "Ana Souza", birthDate: "1990-05-10", cpf: CPF, phone: "+55 92 99123-4567", email: "ana@exemplo.com" },
    acceptTerms: true,
    acceptWhatsapp: false,
    ...over,
  };
}

const fieldsOf = (plan: ReturnType<typeof planStudentSignup>) => (plan.ok ? [] : plan.fields.map((f) => f.field));

describe("planStudentSignup (cadastro pelo link, doc product/34)", () => {
  it("adulto: um aluno com o proprio CPF e o WhatsApp no formato do cadastro", () => {
    const plan = planStudentSignup(input(), TODAY, true);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.students).toHaveLength(1);
    expect(plan.students[0]).toMatchObject({ kind: "adult", cpf: CPF, phone: "+5592991234567", email: "ana@exemplo.com" });
  });

  it("irmaos: o responsavel vira o responsavel financeiro de cada menor", () => {
    const plan = planStudentSignup(
      input({
        who: "dependents",
        adult: { name: "Ana Souza", cpf: CPF, phone: "92991234567", email: "ana@exemplo.com", relationship: "Mãe" },
        dependents: [
          { name: "Leo Souza", birthDate: "2015-03-01" },
          { name: "Bia Souza", birthDate: "2018-07-20" },
        ],
      }),
      TODAY,
      true,
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.students.map((s) => s.kind)).toEqual(["minor", "minor"]);
    for (const s of plan.students) {
      expect(s.cpf).toBeUndefined();
      expect(s.guardians).toEqual([
        { name: "Ana Souza", relationship: "Mãe", phone: "+5592991234567", email: "ana@exemplo.com", cpf: CPF, financial: true },
      ]);
    }
  });

  it("eu e meu dependente: o adulto e o menor", () => {
    const plan = planStudentSignup(input({ who: "both", dependents: [{ name: "Leo Souza", birthDate: "2015-03-01" }] }), TODAY, false);
    expect(plan.ok && plan.students.map((s) => s.kind)).toEqual(["adult", "minor"]);
  });

  it("CPF obrigatorio so com pagamento online ligado", () => {
    const noCpf = input({ adult: { ...input().adult, cpf: "" } });
    expect(fieldsOf(planStudentSignup(noCpf, TODAY, true))).toContain("adult.cpf");
    expect(planStudentSignup(noCpf, TODAY, false).ok).toBe(true);
    expect(fieldsOf(planStudentSignup(input({ adult: { ...input().adult, cpf: "11111111111" } }), TODAY, false))).toContain("adult.cpf");
  });

  it("idade: menor nao se cadastra em Eu e maior nao entra como dependente", () => {
    expect(fieldsOf(planStudentSignup(input({ adult: { ...input().adult, birthDate: "2012-01-01" } }), TODAY, false))).toContain(
      "adult.birthDate",
    );
    const adultAsDependent = input({ who: "dependents", dependents: [{ name: "Leo Souza", birthDate: "2000-01-01" }] });
    expect(fieldsOf(planStudentSignup(adultAsDependent, TODAY, false))).toContain("dependents.0.birthDate");
  });

  it("limite de alunos por link e aceite obrigatorio", () => {
    const many = Array.from({ length: STUDENT_SIGNUP_MAX_STUDENTS }, (_, i) => ({ name: `Filho ${i + 1}`, birthDate: "2015-01-01" }));
    expect(fieldsOf(planStudentSignup(input({ who: "both", dependents: many }), TODAY, false))).toContain("dependents");
    expect(planStudentSignup(input({ who: "dependents", dependents: many }), TODAY, false).ok).toBe(true);
    expect(fieldsOf(planStudentSignup(input({ acceptTerms: false }), TODAY, false))).toEqual(["acceptTerms"]);
  });

  it("endereco: vazio vale; comecado precisa do basico", () => {
    expect(planStudentSignup(input({ address: { postalCode: "", street: "" } }), TODAY, false).ok).toBe(true);
    const partial = fieldsOf(planStudentSignup(input({ address: { postalCode: "69041010" } }), TODAY, false));
    expect(partial).toEqual(expect.arrayContaining(["address.street", "address.number", "address.city", "address.state"]));
  });

  it("codigo do link: 24 letras minusculas e numeros", () => {
    const code = newSignupCode((size) => Uint8Array.from({ length: size }, (_, i) => i * 7));
    expect(code).toMatch(/^[a-z0-9]{24}$/);
  });
});
