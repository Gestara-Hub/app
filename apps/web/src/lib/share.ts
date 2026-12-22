/**
 * Compartilhar pelo menu do celular (Web Share, doc technical/10, 20/12/2026).
 * Arquivo (ingresso, comprovante) vai como arquivo quando o aparelho aceita;
 * senao, vai o link.
 */
export interface ShareFile {
  /** Endereco do arquivo no app (mesmo site). */
  url: string;
  name: string;
  type: string;
}

export interface ShareContent {
  title?: string;
  text?: string;
  url?: string;
}

export type ShareOutcome = "shared" | "cancelled" | "failed";

/** O aparelho tem o menu de compartilhar (celular e alguns computadores). */
export function canShareNatively(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/** Baixa o arquivo e devolve so se o aparelho aceitar compartilhar arquivo. */
export async function loadShareFile(file: ShareFile): Promise<File | null> {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return null;
  try {
    const response = await fetch(file.url);
    if (!response.ok) return null;
    const loaded = new File([await response.blob()], file.name, { type: file.type });
    return navigator.canShare({ files: [loaded] }) ? loaded : null;
  } catch {
    return null;
  }
}

/**
 * Abre o menu de compartilhar. Com `file`, compartilha o arquivo (o texto vai
 * junto onde o app de destino aceita). Fechar o menu e "cancelled", nao erro.
 */
export async function shareNatively(content: ShareContent, file?: File | null): Promise<ShareOutcome> {
  if (!canShareNatively()) return "failed";
  try {
    await navigator.share(file ? { files: [file], title: content.title, text: content.text } : content);
    return "shared";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "cancelled" : "failed";
  }
}
