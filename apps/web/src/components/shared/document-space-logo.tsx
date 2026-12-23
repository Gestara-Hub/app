"use client";

import { useState } from "react";

/**
 * Logo do espaco na previa dos documentos (/api/documents/logo). Sem logo a
 * rota responde 204 e a imagem some: o cabecalho fica so com o nome.
 */
export function DocumentSpaceLogo() {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- logo dinamica do espaco
    <img src="/api/documents/logo" alt="" className="h-10 w-auto max-w-32 object-contain object-left" onError={() => setMissing(true)} />
  );
}
