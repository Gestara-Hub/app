import type {
  Address,
  ApiErrorField,
  PublicStudentSignupInput,
  StudentGuardian,
} from "@gestarahub/contracts";
import { ageOn, cpfDigits, isValidCpf } from "@gestarahub/core/payer";
import { whatsappNumber } from "@/lib/whatsapp/format";

/**
 * Regras do cadastro do aluno pelo link (doc product/34), puras: conferem o
 * que a pagina publica mandou e montam os cadastros a criar. O servico do
 * servidor (`services/server/studentSignupLink.ts`) cuida do link e da gravacao.
 */

export const STUDENT_SIGNUP_MAX_STUDENTS = 5;
export const STUDENT_SIGNUP_LINK_DAYS = 3;

const MAX = { name: 120, phone: 20, email: 160, relationship: 60, street: 160, number: 20, complement: 80, neighborhood: 80, city: 80 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Um cadastro a criar: aluno adulto (paga com o proprio CPF) ou dependente menor (paga o responsavel). */
export interface PlannedStudent {
  name: string;
  birthDate: string;
  kind: "adult" | "minor";
  cpf?: string;
  /** Com o "+" (E.164), como o cadastro guarda. */
  phone?: string;
  email?: string;
  guardians?: StudentGuardian[];
  address?: Address;
}

export type StudentSignupPlan =
  | { ok: true; students: PlannedStudent[]; adultName: string }
  | { ok: false; fields: ApiErrorField[] };

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const tooLong = (value: string, max: number) => value.length > max;

function validDate(value: string, today: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value <= today && value >= "1900-01-01";
}

/** Endereco opcional: vazio vale; comecou, precisa do basico (CEP, rua, numero, cidade e UF). */
function addressOf(raw: Partial<Address> | undefined, fields: ApiErrorField[]): Address | undefined {
  if (!raw) return undefined;
  const a = {
    postalCode: text(raw.postalCode).replace(/\D/g, ""),
    street: text(raw.street),
    number: text(raw.number),
    complement: text(raw.complement),
    neighborhood: text(raw.neighborhood),
    city: text(raw.city),
    state: text(raw.state).toUpperCase(),
  };
  if (!Object.values(a).some(Boolean)) return undefined;
  if (a.postalCode.length !== 8) fields.push({ field: "address.postalCode", message: "Informe o CEP com 8 números." });
  if (!a.street || tooLong(a.street, MAX.street)) fields.push({ field: "address.street", message: "Informe a rua." });
  if (!a.number || tooLong(a.number, MAX.number)) fields.push({ field: "address.number", message: "Informe o número." });
  if (tooLong(a.complement, MAX.complement)) fields.push({ field: "address.complement", message: "Complemento muito longo." });
  if (tooLong(a.neighborhood, MAX.neighborhood)) fields.push({ field: "address.neighborhood", message: "Bairro muito longo." });
  if (!a.city || tooLong(a.city, MAX.city)) fields.push({ field: "address.city", message: "Informe a cidade." });
  if (!/^[A-Z]{2}$/.test(a.state)) fields.push({ field: "address.state", message: "Informe a UF." });
  return {
    postalCode: a.postalCode,
    street: a.street,
    number: a.number,
    ...(a.complement ? { complement: a.complement } : {}),
    neighborhood: a.neighborhood,
    city: a.city,
    state: a.state,
  };
}

/**
 * Confere o envio e monta os cadastros. `cpfRequired`: o espaco tem pagamento
 * online ativo, entao o CPF de quem paga e obrigatorio (sem ele a cobranca trava).
 */
export function planStudentSignup(input: PublicStudentSignupInput, today: string, cpfRequired: boolean): StudentSignupPlan {
  const fields: ApiErrorField[] = [];
  const who = input.who;
  if (who !== "self" && who !== "dependents" && who !== "both") {
    return { ok: false, fields: [{ field: "who", message: "Escolha quem vai fazer aula." }] };
  }
  const withSelf = who === "self" || who === "both";
  const withDependents = who === "dependents" || who === "both";

  const adult = input.adult ?? ({} as PublicStudentSignupInput["adult"]);
  const name = text(adult.name);
  if (name.length < 2 || tooLong(name, MAX.name)) fields.push({ field: "adult.name", message: "Informe o nome completo." });
  const phoneRaw = text(adult.phone);
  const phone = whatsappNumber(phoneRaw);
  if (!phone || tooLong(phoneRaw, MAX.phone)) fields.push({ field: "adult.phone", message: "Informe o WhatsApp com DDD." });
  const email = text(adult.email);
  if (!email) fields.push({ field: "adult.email", message: "Informe o e-mail." });
  else if (tooLong(email, MAX.email) || !EMAIL_RE.test(email)) fields.push({ field: "adult.email", message: "Informe um e-mail válido." });
  const cpf = cpfDigits(text(adult.cpf));
  if (cpf ? !isValidCpf(cpf) : cpfRequired) {
    fields.push({ field: "adult.cpf", message: cpf ? "Informe um CPF válido." : "Informe o CPF de quem paga." });
  }
  const relationship = text(adult.relationship);
  if (tooLong(relationship, MAX.relationship)) fields.push({ field: "adult.relationship", message: "Parentesco muito longo." });

  const adultBirth = text(adult.birthDate);
  if (withSelf) {
    if (!adultBirth || !validDate(adultBirth, today)) {
      fields.push({ field: "adult.birthDate", message: "Informe a data de nascimento." });
    } else if ((ageOn(adultBirth, today) ?? 0) < 18) {
      fields.push({ field: "adult.birthDate", message: "Menor de 18 anos: o responsável preenche, em \"Meu filho ou dependente\"." });
    }
  }

  const dependents = withDependents ? (Array.isArray(input.dependents) ? input.dependents : []) : [];
  const room = STUDENT_SIGNUP_MAX_STUDENTS - (withSelf ? 1 : 0);
  if (withDependents && dependents.length === 0) fields.push({ field: "dependents", message: "Adicione ao menos um aluno." });
  if (dependents.length > room) fields.push({ field: "dependents", message: `No máximo ${STUDENT_SIGNUP_MAX_STUDENTS} alunos por link.` });
  dependents.slice(0, room).forEach((d, i) => {
    const dName = text(d?.name);
    if (dName.length < 2 || tooLong(dName, MAX.name)) fields.push({ field: `dependents.${i}.name`, message: "Informe o nome completo." });
    const birth = text(d?.birthDate);
    if (!birth || !validDate(birth, today)) {
      fields.push({ field: `dependents.${i}.birthDate`, message: "Informe a data de nascimento." });
    } else if ((ageOn(birth, today) ?? 0) >= 18) {
      fields.push({ field: `dependents.${i}.birthDate`, message: "Maior de 18 anos se cadastra em \"Eu\", com o próprio CPF." });
    }
  });

  const address = addressOf(input.address, fields);
  if (!input.acceptTerms) fields.push({ field: "acceptTerms", message: "Aceite para concluir o cadastro." });
  if (fields.length > 0) return { ok: false, fields };

  const e164 = `+${phone}`;
  const students: PlannedStudent[] = [];
  if (withSelf) {
    students.push({
      name,
      birthDate: adultBirth,
      kind: "adult",
      ...(cpf ? { cpf } : {}),
      phone: e164,
      email,
      ...(address ? { address } : {}),
    });
  }
  const guardian: StudentGuardian = {
    name,
    relationship: relationship || "Responsável",
    phone: e164,
    email,
    ...(cpf ? { cpf } : {}),
    // Paga a cobranca online do menor (resolveOnlinePayer).
    financial: true,
  };
  for (const d of dependents) {
    students.push({
      name: text(d.name),
      birthDate: text(d.birthDate),
      kind: "minor",
      guardians: [{ ...guardian }],
      ...(address ? { address } : {}),
    });
  }
  return { ok: true, students, adultName: name };
}

/** Codigo do link: aleatorio, so letras minusculas e numeros (o formato que a tabela aceita). */
export function newSignupCode(randomBytes: (size: number) => Uint8Array): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(randomBytes(24), (b) => alphabet[b % alphabet.length]).join("");
}
