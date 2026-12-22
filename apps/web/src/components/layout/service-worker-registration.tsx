"use client";

import { useEffect } from "react";
import { APP_VERSION } from "@/config/release";

/**
 * Liga o service worker do app (`public/sw.js`, doc technical/10, 20/12/2026):
 * a tela "Sem internet" no lugar da do navegador e a leitura de ingressos sem
 * rede. So na versao publicada: em desenvolvimento os arquivos nao tem nome por
 * versao, e nos testes automaticos (`navigator.webdriver`) o service worker
 * passaria a responder as telas no lugar das rotas simuladas.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (APP_VERSION === "dev" || navigator.webdriver || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Sem suporte (http fora de localhost, modo privado): o app segue sem ele.
      });
    };
    // Depois da tela pronta, para nao disputar a rede com a abertura.
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);
  return null;
}
