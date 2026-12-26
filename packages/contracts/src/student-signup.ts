import type { Address, DateISO, DateTimeISO, Id } from "./common";

/**
 * Cadastro do aluno pelo link (doc product/34, 26/12/2026). A equipe gera um
 * link de uso unico; a pessoa preenche os proprios dados e os dos filhos. A
 * pagina publica so cria cadastros novos e nao devolve dado de aluno.
 */

/** Quem vai fazer aula: o proprio adulto, so dependentes menores, ou os dois. */
export type StudentSignupWho = "self" | "dependents" | "both";

/** Por que o link nao aceita mais. */
export type StudentSignupClosedReason = "used" | "expired" | "canceled" | "plan";

/** O que a pagina publica mostra (nenhum dado de aluno). */
export interface PublicStudentSignupView {
  code: string;
  organizationName: string;
  /** Com pagamento online ativo, o CPF de quem paga e obrigatorio. */
  cpfRequired: boolean;
  maxStudents: number;
  open: boolean;
  closedReason?: StudentSignupClosedReason;
}

export interface PublicStudentSignupPerson {
  name: string;
  birthDate: DateISO;
}

export interface PublicStudentSignupInput {
  code: string;
  who: StudentSignupWho;
  /** Adulto que preenche: o aluno ("self"/"both") ou o responsavel ("dependents"/"both"). */
  adult: {
    name: string;
    /** Obrigatorio quando o adulto tambem e aluno. */
    birthDate?: DateISO;
    cpf?: string;
    phone: string;
    email: string;
    /** Parentesco com os dependentes ("Mãe", "Pai"...). */
    relationship?: string;
  };
  /** Dependentes menores de 18 anos. */
  dependents?: PublicStudentSignupPerson[];
  address?: Partial<Address>;
  acceptTerms: boolean;
  acceptWhatsapp: boolean;
  /** Captcha invisivel (lib/security/turnstile). */
  captchaToken?: string;
  /** Campo-armadilha: robo preenche. */
  website?: string;
}

export interface PublicStudentSignupResult {
  /** Quantos cadastros foram criados. */
  created: number;
}

/** Link na tela da equipe (sem dado de aluno: so situacao e datas). */
export interface StudentSignupLink {
  id: Id;
  code: string;
  url: string;
  createdAt: DateTimeISO;
  expiresAt: DateTimeISO;
  createdByName?: string;
  status: "open" | "used" | "expired" | "canceled";
  usedAt?: DateTimeISO;
  studentsCreated: number;
}
