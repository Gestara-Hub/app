/**
 * Abrir o WhatsApp do aparelho (envio assistido).
 *
 * Com o app instalado (PWA, `display-mode: standalone`), `window.open(..., "_blank")`
 * abre uma janela nova do proprio app: o WhatsApp abre por cima e, na volta,
 * a pessoa cai nessa janela em branco, sem caminho de volta para a tela em que
 * estava (17/11/2026). No app instalado, a navegacao vai na mesma janela: o
 * sistema entrega o endereco do WhatsApp ao aplicativo (ou a uma folha do
 * navegador por cima) e o app fica intacto por baixo. No navegador comum segue
 * a aba nova.
 */

export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function openWhatsApp(url: string): void {
  if (isStandaloneApp()) {
    window.location.assign(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Abre o WhatsApp com um endereco que ainda vai chegar do servidor (link
 * assinado, 22/12/2026). A aba abre ja no clique, senao o navegador bloqueia a
 * janela aberta depois da espera; quando o endereco chega, ela vai para la. No
 * app instalado, espera e navega na mesma janela. Falha: fecha a aba e repassa.
 */
export async function openWhatsAppWhenReady(url: Promise<string>): Promise<void> {
  if (isStandaloneApp()) {
    window.location.assign(await url);
    return;
  }
  const tab = window.open("about:blank", "_blank");
  try {
    const target = await url;
    if (tab) {
      tab.opener = null;
      tab.location.href = target;
    } else {
      window.open(target, "_blank", "noopener,noreferrer");
    }
  } catch (error) {
    tab?.close();
    throw error;
  }
}
