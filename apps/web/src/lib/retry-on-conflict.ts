/**
 * Gravacao em segundo plano que pode cruzar com outra do mesmo espaco (10/12/2026):
 * a gravacao do espaco confere a versao e recusa com CONFLICT quando outra entrou
 * no meio. Para rotinas que podem ser refeitas sem estrago (relem e regravam),
 * tenta de novo algumas vezes antes de desistir.
 */
export function isConflictError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "CONFLICT";
}

export async function retryOnConflict<T>(fn: () => Promise<T>, delaysMs: readonly number[] = [500, 1500, 3000]): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (!isConflictError(error) || attempt >= delaysMs.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
    }
  }
}
