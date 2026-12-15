import { logError } from "@/lib/log";
import { toast } from "@/lib/toast";
import { isStandaloneApp } from "@/lib/whatsapp/open";

/**
 * Abrir ou baixar um documento gerado no servidor (`/api/documents/...`).
 *
 * No navegador comum, o PDF abre numa aba nova e o CSV baixa direto. No app
 * instalado (PWA), a aba nova vira uma folha por cima do app, so de leitura,
 * sem como salvar (08/12/2026). Ali o arquivo e baixado aqui e entregue ao
 * celular: a folha de compartilhar (com "Salvar em Arquivos") ou, sem ela, o
 * download comum.
 */
export function openServerDocument(url: string, fallbackFileName: string): void {
  if (!isStandaloneApp()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  void deliverInApp(url, fallbackFileName);
}

export type DownloadResult = { ok: true } | { ok: false; message: string };

/**
 * Baixar um arquivo do servidor por POST (ex.: com o codigo de confirmacao). O
 * erro volta para a tela; o link comum com `download` salvava a resposta de erro
 * como se fosse o arquivo (15/12/2026).
 */
export async function downloadServerFile(url: string, body: unknown, fallbackFileName: string): Promise<DownloadResult> {
  let file: File;
  try {
    const response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) return { ok: false, message: (await serverMessageOf(response)) ?? DOWNLOAD_ERROR };
    file = await fileFrom(response, fallbackFileName);
  } catch (error) {
    logError("[downloadServerFile] Erro ao baixar o arquivo:", error);
    return { ok: false, message: DOWNLOAD_ERROR };
  }
  if (isStandaloneApp()) await shareOrSave(file);
  else saveWithLink(file);
  return { ok: true };
}

const DOWNLOAD_ERROR = "Não foi possível baixar o arquivo. Tente de novo.";

async function fileFrom(response: Response, fallbackFileName: string): Promise<File> {
  const blob = await response.blob();
  return new File([blob], fileNameOf(response, fallbackFileName), { type: blob.type || "application/octet-stream" });
}

/** Mensagem que o servidor mandou no erro (`{ message }`), se houver. */
async function serverMessageOf(response: Response): Promise<string | undefined> {
  const body: unknown = await response.json().catch(() => null);
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : undefined;
}

/** Nome do arquivo no `Content-Disposition` do servidor, ou o nome reserva. */
function fileNameOf(response: Response, fallback: string): string {
  const header = response.headers.get("content-disposition") ?? "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  return match ? decodeURIComponent(match[1]) : fallback;
}

async function deliverInApp(url: string, fallbackFileName: string): Promise<void> {
  const loading = toast.loading("Preparando o arquivo...");
  let file: File;
  try {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    file = await fileFrom(response, fallbackFileName);
  } catch (error) {
    toast.dismiss(loading);
    logError("[openServerDocument] Erro ao baixar o documento:", error);
    toast.error(DOWNLOAD_ERROR);
    return;
  }
  toast.dismiss(loading);
  await shareOrSave(file);
}

/** App instalado: a folha de compartilhar do celular ou, sem ela, o download comum. */
async function shareOrSave(file: File): Promise<void> {
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  if (!canShare) {
    saveWithLink(file);
    return;
  }
  try {
    await navigator.share({ files: [file], title: file.name });
  } catch (error) {
    // Fechou a folha: nada a fazer.
    if (error instanceof DOMException && error.name === "AbortError") return;
    // O celular pede um toque novo depois da espera do download: o aviso traz o botao.
    toast.success("Arquivo pronto.", {
      duration: 15_000,
      action: { label: "Salvar", onClick: () => void navigator.share({ files: [file], title: file.name }).catch(() => saveWithLink(file)) },
    });
  }
}

/** Download comum pelo navegador do app (sem a folha de compartilhar). */
function saveWithLink(file: File): void {
  const href = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = href;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
