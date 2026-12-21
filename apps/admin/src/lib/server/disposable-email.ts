import "server-only";
import domains from "disposable-email-domains/index.json";
import wildcards from "disposable-email-domains/wildcard.json";

/**
 * Dono com e-mail temporario (22/12/2026): o app recusa no cadastro (doc
 * technical/21 §3); aqui so marca os espacos que ja existem, pela mesma lista.
 */
const LISTED = new Set((domains as string[]).map((d) => d.toLowerCase()));
const WILDCARDS = new Set((wildcards as string[]).map((d) => d.toLowerCase()));

export function isDisposableEmail(email: string | null | undefined): boolean {
  const domain = email?.trim().toLowerCase().split("@")[1];
  if (!domain) return false;
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join(".");
    if (LISTED.has(candidate) || (i > 0 && WILDCARDS.has(candidate))) return true;
  }
  return false;
}
