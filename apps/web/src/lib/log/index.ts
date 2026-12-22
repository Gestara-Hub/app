import { fingerprintOf, maskStack, maskText, maskValue, newReference } from "./mask";

export { dbError } from "./db-error";

/**
 * Registro de erros (doc technical/21). Uma porta so, no servidor e no
 * navegador, com a mesma forma de chamada do `console.error`:
 *
 *   logError("[cron:daily] Mensalidades falharam no espaço", err);
 *   reportError("turmas.markAttendance", err, { organizationId, context });
 *
 * O texto e mascarado (sem CPF, token, senha), sai sempre no console (no
 * servidor, uma linha JSON no log da Vercel) e vai para o destino registrado:
 * no servidor, a tabela `error_logs` (`server-sink.ts`, ligado no
 * `instrumentation.ts`); no navegador, uma acao do servidor com limite de
 * envio (ligada no layout do app). Sem destino (testes), so o console.
 * Registrar erro nunca lanca nem derruba a operacao.
 */

export type ErrorSource = "server" | "browser" | "cron" | "webhook";
export type ErrorLevel = "error" | "warn";

export interface ErrorEntry {
  level: ErrorLevel;
  source: ErrorSource;
  event: string;
  message: string;
  stack?: string;
  context?: Record<string, unknown>;
  /** So no servidor, de fonte confiavel (sessao, rotina). O navegador nunca manda. */
  organizationId?: string;
  userId?: string;
  fingerprint: string;
  reference: string;
}

type ErrorSink = (entry: ErrorEntry) => Promise<void>;
type ScopeRunner = <T>(fn: () => Promise<T>) => Promise<T>;

/**
 * Destino e escopo ficam no objeto global do processo, nao numa variavel do
 * modulo: o Next compila o `instrumentation.ts` num pacote separado do resto
 * do servidor, e cada pacote teria a sua copia deste modulo (o destino ligado
 * la nao chegava as acoes).
 */
interface LogGlobals {
  sink?: ErrorSink;
  scopeRunner?: ScopeRunner;
  /** Segura a funcao viva ate o registro terminar (servidor: `after` do Next). */
  keepAlive?: (pending: Promise<unknown>) => void;
  denied?: (status: number | undefined, event: string, who?: DeniedWho) => void;
}
const globals = ((globalThis as { __gestarahubLog?: LogGlobals }).__gestarahubLog ??= {});

/** Liga o destino (servidor: banco; navegador: acao do servidor). */
export function setErrorSink(next: ErrorSink | undefined): void {
  globals.sink = next;
}

/** Liga a contagem de pedidos recusados (so no servidor; `lib/security/denied-alert.ts`, 22/12/2026). */
export type DeniedWho = { userId?: string; organizationId?: string };

export function setDeniedRequestHook(next: ((status: number | undefined, event: string, who?: DeniedWho) => void) | undefined): void {
  globals.denied = next;
}

/** Pedido recusado de proposito (403, 415): conta para o alerta de recusas em serie. */
export function noteDenied(status: number | undefined, event: string, who?: DeniedWho): void {
  try {
    globals.denied?.(status, event, who);
  } catch {
    // Contar nao pode derrubar a resposta.
  }
}

/**
 * Liga o "segurar viva" (so no servidor; `server-sink.ts`, 25/11/2026): o
 * `logError` nao espera o registro, e a acao respondia antes; a Vercel
 * congelava a funcao e o alerta de erro novo por e-mail nao saia.
 */
export function setErrorKeepAlive(next: ((pending: Promise<unknown>) => void) | undefined): void {
  globals.keepAlive = next;
}

/**
 * Tarefa disparada sem esperar no servidor (`void tarefa()`): segura a funcao
 * viva ate ela terminar, com os registros de erro dela. No navegador, nada.
 */
export function keepTaskAlive(pending: Promise<unknown>): void {
  globals.keepAlive?.(pending);
}

/** Liga o escopo por requisicao (so no servidor; `server-sink.ts`). */
export function setErrorScopeRunner(next: ScopeRunner | undefined): void {
  globals.scopeRunner = next;
}

/**
 * Roda `fn` num escopo de requisicao: erros registrados dentro dele saem com o
 * espaco e o usuario da sessao (anotados por `requireTenant`).
 */
export function withErrorScope<T>(fn: () => Promise<T>): Promise<T> {
  return globals.scopeRunner ? globals.scopeRunner(fn) : fn();
}

const isServer = typeof window === "undefined";

export interface ReportOptions {
  level?: ErrorLevel;
  source?: ErrorSource;
  organizationId?: string;
  userId?: string;
  context?: Record<string, unknown>;
  /** Codigo ja mostrado ao usuario (senao, um novo). */
  reference?: string;
}

/**
 * Registra um erro com evento e contexto. Devolve o codigo curto para mostrar
 * ao usuario. A gravacao no destino e aguardada (no servidor, a funcao pode
 * congelar logo depois da resposta), com prazo curto.
 */
export function reportError(event: string, error: unknown, options: ReportOptions = {}): Promise<string> {
  return report(buildEntry(event, error, options));
}

async function report(entry: ErrorEntry): Promise<string> {
  writeConsole(entry);
  const sink = globals.sink;
  if (sink) {
    try {
      const pending = sink(entry);
      // Registrado ainda dentro da requisicao: o resto (alerta) termina depois da resposta.
      globals.keepAlive?.(pending);
      await Promise.race([pending, new Promise<void>((resolve) => setTimeout(resolve, 2000))]);
    } catch {
      // O destino falhou (banco fora, rede): a linha do console ja ficou.
    }
  }
  return entry.reference;
}

/** Igual ao `console.error`, com registro: "[evento] texto", erro e detalhes. */
export function logError(...args: unknown[]): void {
  void logFromArgs("error", args);
}

/** Igual ao `console.warn`, com registro (nivel aviso). */
export function logWarn(...args: unknown[]): void {
  void logFromArgs("warn", args);
}

function logFromArgs(level: ErrorLevel, args: unknown[]): Promise<string> {
  const [first, ...rest] = args;
  let event = isServer ? "server" : "browser";
  let message = "";
  if (typeof first === "string") {
    const tagged = /^\[([^\]]+)\]\s*([\s\S]*)$/.exec(first);
    if (tagged) {
      event = tagged[1];
      message = tagged[2];
    } else {
      message = first;
    }
  } else if (first !== undefined) {
    rest.unshift(first);
  }
  const error = rest.find((item) => item instanceof Error);
  const details = rest.filter((item) => item !== error);
  // Numeros e textos soltos (status, corpo da resposta) entram na mensagem.
  const inline = details.filter((item) => typeof item === "string" || typeof item === "number");
  const objects = details.filter((item) => typeof item === "object" && item !== null);
  const text = [message.replace(/:\s*$/, ""), ...inline.map(String), error ? (error as Error).message : ""]
    .filter(Boolean)
    .join(": ");
  return report(
    buildEntry(
      event,
      error ?? new Error(text || "erro sem mensagem"),
      { level, context: objects.length > 0 ? { details: objects.length === 1 ? objects[0] : objects } : undefined },
      text || undefined,
    ),
  );
}

function buildEntry(event: string, error: unknown, options: ReportOptions, messageOverride?: string): ErrorEntry {
  const err = error instanceof Error ? error : undefined;
  const raw =
    messageOverride ??
    (err ? err.message : typeof error === "string" ? error : safeJson(error)) ??
    "erro sem mensagem";
  const message = maskText(raw);
  const stack = err?.stack ? maskStack(err.stack) : undefined;
  const cause = err && "cause" in err && err.cause ? { cause: maskValue(err.cause) } : {};
  const errorCode = (err as { code?: unknown } | undefined)?.code;
  const code = typeof errorCode === "string" ? { code: errorCode } : {};
  // Versão do app (commit) em todo erro de servidor: mostra se o erro nasceu num deploy.
  const release = isServer && process.env.VERCEL_GIT_COMMIT_SHA ? { release: process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) } : {};
  const context = { ...release, ...code, ...cause, ...((maskValue(options.context ?? {}) as Record<string, unknown>) ?? {}) };
  return {
    level: options.level ?? "error",
    source: options.source ?? (isServer ? "server" : "browser"),
    event: event.slice(0, 200),
    message,
    stack,
    context: Object.keys(context).length > 0 ? context : undefined,
    organizationId: options.organizationId,
    userId: options.userId,
    fingerprint: fingerprintOf(event, message, stack),
    reference: options.reference ?? newReference(),
  };
}

function safeJson(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

/** Producao: uma linha JSON (filtravel no log da Vercel). Desenvolvimento: texto legivel. */
function writeConsole(entry: ErrorEntry): void {
  const write = entry.level === "warn" ? console.warn : console.error;
  if (isServer && process.env.NODE_ENV === "production") {
    write(
      JSON.stringify({
        level: entry.level,
        source: entry.source,
        event: entry.event,
        message: entry.message,
        reference: entry.reference,
        organizationId: entry.organizationId,
        userId: entry.userId,
        context: entry.context,
        stack: entry.stack,
      }),
    );
    return;
  }
  write(`[${entry.event}] ${entry.message} (código ${entry.reference})`, entry.stack ?? "", entry.context ?? "");
}
