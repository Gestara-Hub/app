"use client";

import { useEffect } from "react";
import { openServerDocument } from "@/lib/documents/open-document";
import { isStandaloneApp } from "@/lib/whatsapp/open";

const DOCUMENTS_PATH = "/api/documents/";

/**
 * App instalado (PWA): todo link para um documento do servidor (PDF de
 * relatorio, recibo, certificado, boletim...) baixa o arquivo e entrega ao
 * celular, em vez de abrir a folha so de leitura por cima do app (08/12/2026).
 * No navegador comum nao faz nada: os links seguem como sempre.
 */
export function StandaloneDocumentLinks() {
  useEffect(() => {
    if (!isStandaloneApp()) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || !url.pathname.startsWith(DOCUMENTS_PATH)) return;
      event.preventDefault();
      const name = anchor.getAttribute("download") || `${url.pathname.split("/").filter(Boolean).pop() ?? "documento"}.pdf`;
      openServerDocument(url.pathname + url.search, name);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
