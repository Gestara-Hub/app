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

/**
 * Baixar um arquivo do servidor com aviso na tela se falhar. O link comum com
 * `download` salvava a resposta de erro como se fosse o arquivo (15/12/2026).
 */
export function downloadServerFile(url: string, fallbackFileName: string): Promise<void> {
  return deliverInApp(url, fallbackFileName, { share: isStandaloneApp() });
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

async function deliverInApp(url: string, fallbackFileName: string, { share = true }: { share?: boolean } = {}): Promise<void> {
  const loading = toast.loading("Preparando o arquivo...");
  let file: File;
  let serverMessage: string | undefined;
  try {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) {
      serverMessage = await serverMessageOf(response);
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    file = new File([blob], fileNameOf(response, fallbackFileName), { type: blob.type || "application/octet-stream" });
  } catch (error) {
    toast.dismiss(loading);
    logError("[openServerDocument] Erro ao baixar o documento:", error);
    toast.error(serverMessage ?? "Não foi possível baixar o arquivo. Tente de novo.");
    return;
  }
  toast.dismiss(loading);

  const canShare = share && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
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
