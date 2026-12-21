import { promises as dns } from "node:dns";

/**
 * E-mail temporario (22/12/2026, doc technical/21 §3). Contas com caixa de
 * e-mail descartavel recebem o link de cadastro normalmente, entao confirmar o
 * e-mail nao basta. Duas camadas, sem mandar nada para fora:
 *
 * 1. Lista aberta `disposable-email-domains` (cerca de 120 mil dominios, e os
 *    curingas de subdominio), carregada so no servidor.
 * 2. Servidor de e-mail (MX) do dominio: dominio novo de um servico conhecido
 *    aponta para o mesmo servidor (sharklasers.com -> mail.guerrillamail.com);
 *    dominio que nao existe ou nao recebe e-mail tambem e recusado.
 *
 * Falha de DNS (fora do ar, demora) deixa passar: nao trava cliente de verdade.
 */

export const DISPOSABLE_EMAIL_MESSAGE =
  "Use um e-mail que você acessa sempre. E-mails temporários não são aceitos.";

type Lists = { domains: Set<string>; wildcards: string[] };
let lists: Promise<Lists> | null = null;

function loadLists(): Promise<Lists> {
  lists ??= Promise.all([
    import("disposable-email-domains/index.json"),
    import("disposable-email-domains/wildcard.json"),
  ]).then(([domains, wildcards]) => ({
    domains: new Set((domains.default as string[]).map((d) => d.toLowerCase())),
    wildcards: (wildcards.default as string[]).map((d) => d.toLowerCase()),
  }));
  return lists;
}

/** Dominio ou um dos dominios-pai esta na lista (sub.mailinator.com conta). */
export async function isListedDisposable(domain: string): Promise<boolean> {
  const { domains, wildcards } = await loadLists();
  const labels = domain.toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join(".");
    if (domains.has(candidate)) return true;
    if (i > 0 && wildcards.includes(candidate)) return true;
  }
  return false;
}

const DNS_TIMEOUT_MS = 1500;
const CACHE_MS = 60 * 60 * 1000;
const mxCache = new Map<string, { verdict: MxVerdict; at: number }>();

export type MxVerdict = "ok" | "disposable" | "no_mail" | "unknown";

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), DNS_TIMEOUT_MS)),
  ]);
}

/** Codigos do DNS que dizem "nao existe" (os outros sao falha de consulta). */
const MISSING = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);

export async function mxVerdict(domain: string): Promise<MxVerdict> {
  const key = domain.toLowerCase();
  const cached = mxCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.verdict;
  let verdict: MxVerdict;
  try {
    const records = await withTimeout(dns.resolveMx(key));
    const hosts = records.map((r) => r.exchange.toLowerCase().replace(/\.$/, "")).filter(Boolean);
    // MX nulo ("0 .", RFC 7505): o dominio avisa que nao recebe e-mail.
    if (hosts.length === 0) verdict = "no_mail";
    else verdict = (await Promise.all(hosts.map(isListedDisposable))).some(Boolean) ? "disposable" : "ok";
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    if (!MISSING.has(code)) verdict = "unknown";
    else {
      // Sem MX vale o endereco do proprio dominio (RFC 5321); sem nenhum, nao recebe.
      try {
        await withTimeout(dns.resolve(key));
        verdict = "ok";
      } catch (aErr) {
        verdict = MISSING.has((aErr as { code?: string }).code ?? "") ? "no_mail" : "unknown";
      }
    }
  }
  if (verdict !== "unknown") mxCache.set(key, { verdict, at: Date.now() });
  return verdict;
}

/**
 * `null` quando o e-mail pode ser usado; senao a mensagem para a pessoa.
 * Sem `checkMx`, o servidor de e-mail so e consultado na Vercel.
 */
export async function disposableEmailError(email: string, options: { checkMx?: boolean } = {}): Promise<string | null> {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  if (!domain) return null;
  if (await isListedDisposable(domain)) return DISPOSABLE_EMAIL_MESSAGE;
  // MX so no ar (Vercel): local e testes usam dominios ficticios (.test, .local).
  if (options.checkMx === false || (options.checkMx === undefined && process.env.VERCEL !== "1")) return null;
  const verdict = await mxVerdict(domain);
  if (verdict === "disposable") return DISPOSABLE_EMAIL_MESSAGE;
  if (verdict === "no_mail") return "Este domínio não recebe e-mail. Confira o endereço.";
  return null;
}
