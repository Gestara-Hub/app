"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { takeFormPrefill, type FormPrefill, type FormPrefillKind } from "@/lib/form-prefill";

/**
 * Abre o cadastro da tela quando o endereco traz `?new=1` (atalho do icone do
 * app e "Cadastrar" da Ajuda, doc technical/10 e 26). Abre uma vez e tira o
 * parametro, para voltar ou recarregar nao abrir de novo. Valor guardado pela
 * Ajuda (`setFormPrefill`) vem junto. Sem permissao, so tira o parametro.
 */
export function useOpenFromLink(kind: FormPrefillKind, canCreate: boolean, open: (prefill?: FormPrefill) => void) {
  const wantsNew = useSearchParams().get("new") === "1";
  const pathname = usePathname();
  useEffect(() => {
    if (!wantsNew) return;
    // Depois da hidratacao: a gaveta abre sobre a tela ja montada.
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("new");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      if (canCreate) open(takeFormPrefill(kind));
    }, 0);
    return () => window.clearTimeout(timer);
    // `open` muda a cada render da tela; o que decide e o parametro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew, canCreate, kind, pathname]);
}
