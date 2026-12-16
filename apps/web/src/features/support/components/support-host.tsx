"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { hasSupportLink, SUPPORT_LINK_PARAM } from "@gestarahub/core/support-link";
import { setErrorReporter } from "@/lib/toast";
import { onOpenSupport, openSupport, type OpenSupportDetail } from "../support-events";

// Sob demanda (11/11/2026): a janela de conversa so baixa na primeira abertura.
const SupportSheet = dynamic(() => import("./support-sheet").then((m) => m.SupportSheet), { ssr: false });

/** Tira o pedido do endereco, para recarregar a tela nao abrir de novo. */
function clearSupportLink() {
  if (!hasSupportLink(window.location.search)) return;
  const url = new URL(window.location.href);
  url.searchParams.delete(SUPPORT_LINK_PARAM);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

/**
 * Janela do "Fale com a gente", montada uma vez no layout do app. Qualquer
 * tela abre com `openSupport()` e a conversa ja sai com a tela de origem.
 */
export function SupportHost() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [detail, setDetail] = useState<OpenSupportDetail>({});
  const [origin, setOrigin] = useState(pathname);

  useEffect(
    () =>
      onOpenSupport((next) => {
        setDetail(next);
        setOrigin(window.location.pathname);
        setMounted(true);
        setOpen(true);
      }),
    [],
  );

  // Botão "Fale com a gente" dos e-mails. O endereço só muda ao fechar: quem ainda
  // não terminou a configuração inicial vai para ela, e o pedido segue junto.
  useEffect(() => {
    if (hasSupportLink(window.location.search)) openSupport();
  }, []);

  // O botão "Relatar problema" dos avisos de erro abre a conversa de problema já com o código.
  useEffect(() => {
    setErrorReporter((errorReference) => openSupport({ kind: "bug", errorReference }));
    return () => setErrorReporter(undefined);
  }, []);

  if (!mounted) return null;
  return (
    <SupportSheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setDetail({});
          clearSupportLink();
        }
      }}
      origin={origin}
      draft={detail.draft}
      kind={detail.kind}
      direct={detail.direct}
      errorReference={detail.errorReference}
    />
  );
}
