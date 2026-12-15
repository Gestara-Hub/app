import { SESSION_COOKIE } from "@/lib/session";

/**
 * Recusas do React ao ler o conteudo de uma acao do servidor: o pedido chegou
 * montado a mao (partes fora de ordem, referencia que nao existe) e foi
 * recusado antes de rodar qualquer codigo nosso. O navegador com o app nunca
 * monta assim.
 */
const REJECTED_PAYLOAD_MESSAGES = new Set([
  "Invalid forward reference.",
  "Invalid reference.",
]);

type RequestHeaders = Record<string, string | string[] | undefined>;

const header = (headers: RequestHeaders | undefined, name: string): string => {
  const raw = headers?.[name];
  return Array.isArray(raw) ? raw.join("; ") : (raw ?? "");
};

/**
 * Pedido de robo de varredura (15/12/2026): robos copiam o id da acao do
 * cadastro do codigo publico da pagina inicial e mandam o conteudo de teste da
 * falha "React2Shell"; o React (ja corrigido) recusa. So vale sem login: com o
 * cookie da sessao, o mesmo erro pode ser um defeito de verdade e segue como erro.
 */
export function isRejectedActionPayload(
  error: unknown,
  request: { headers?: RequestHeaders },
  routeType: string,
): boolean {
  if (routeType !== "action") return false;
  const message = error instanceof Error ? error.message : "";
  if (!REJECTED_PAYLOAD_MESSAGES.has(message)) return false;
  return !header(request.headers, "cookie")
    .split(";")
    .some((part) => part.trim().startsWith(`${SESSION_COOKIE}=`));
}

/** Evento fixo e mensagem sem pilha: todas as tentativas somam numa linha so do registro. */
export const REJECTED_ACTION_PAYLOAD_EVENT = "security.action_payload";
export const REJECTED_ACTION_PAYLOAD_MESSAGE = "Pedido de ação montado à mão recusado (sem login).";

/**
 * Contexto do aviso: tela, navegador e a mensagem original do React. Sem IP
 * (dado pessoal; o log da Vercel guarda por pouco tempo, para investigar um pico).
 */
export function rejectedActionPayloadContext(
  error: unknown,
  request: { path: string; method: string; headers?: RequestHeaders },
): Record<string, unknown> {
  const userAgent = header(request.headers, "user-agent").slice(0, 300);
  return {
    path: request.path,
    method: request.method,
    reactMessage: error instanceof Error ? error.message : String(error),
    ...(userAgent ? { userAgent } : {}),
  };
}
