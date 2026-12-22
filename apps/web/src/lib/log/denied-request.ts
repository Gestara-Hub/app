import { isApiError } from "@gestarahub/contracts";

/**
 * Pedido recusado de proposito: sessao vencida (401) ou sem permissao (403).
 * A acao lanca o ApiError e o Next o entrega ao onRequestError, as vezes como
 * Error com o JSON na mensagem. Nao e defeito: o servidor fez o que devia
 * (21/12/2026, chamadas montadas a mao enchiam o registro de erros).
 */
export function isDeniedRequest(error: unknown): boolean {
  const apiError = isApiError(error) ? error : parseApiError(error);
  return apiError?.httpStatus === 401 || apiError?.httpStatus === 403;
}

/** Status do pedido recusado (401 ou 403), para a contagem de recusas em serie. */
export function deniedStatus(error: unknown): number | undefined {
  return (isApiError(error) ? error : parseApiError(error))?.httpStatus;
}

function parseApiError(error: unknown): { httpStatus?: number } | null {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (!message.startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(message);
    return isApiError(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
