import type { Metadata } from "next";
import { PublicAuthShell } from "@/components/shared/public-auth-shell";
import { StopTips } from "./stop-tips";

export const metadata: Metadata = { title: "Dicas por e-mail | GestaraHub", robots: { index: false, follow: false } };

/**
 * Link do rodape dos e-mails automaticos (doc product/33). Abrir nao muda nada:
 * o botao confirma, porque o leitor de links do e-mail abre a pagina sozinho.
 */
export default async function StopTipsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <PublicAuthShell title="Parar as dicas de início?" subtitle="Avisos da conta e do plano continuam chegando.">
      <StopTips token={token} />
    </PublicAuthShell>
  );
}
