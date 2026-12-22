/**
 * Formulario aberto ja preenchido a partir de outra tela (a Ajuda, doc
 * technical/26 18.2, 20/12/2026). O valor viaja pelo `sessionStorage`, nunca
 * pela URL: o nome de um aluno nao pode ir para o historico nem para as
 * medicoes de uso. A tela de destino abre com `?new=1` e consome o valor.
 */
export type FormPrefillKind = "student" | "class" | "event";

export interface FormPrefill {
  name: string;
}

const KEY = "gestarahub:form-prefill";
/** Valor esquecido (a pessoa nao chegou na tela) perde a validade. */
const MAX_AGE_MS = 5 * 60_000;

export function setFormPrefill(kind: FormPrefillKind, values: FormPrefill, now = Date.now()): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ kind, values, at: now }));
  } catch {
    // Sem armazenamento (modo privado antigo): o formulario abre vazio.
  }
}

/** Le e apaga o valor guardado para este formulario (outro tipo fica onde esta). */
export function takeFormPrefill(kind: FormPrefillKind, now = Date.now()): FormPrefill | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return undefined;
    const saved = JSON.parse(raw) as { kind?: string; values?: FormPrefill; at?: number };
    if (saved.kind !== kind) return undefined;
    sessionStorage.removeItem(KEY);
    if (typeof saved.at !== "number" || now - saved.at > MAX_AGE_MS) return undefined;
    const name = typeof saved.values?.name === "string" ? saved.values.name.trim().slice(0, 120) : "";
    return name ? { name } : undefined;
  } catch {
    return undefined;
  }
}
