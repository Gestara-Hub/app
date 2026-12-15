import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicAuthShell } from "@/components/shared/public-auth-shell";
import { platformTexts } from "@/services/server/platformSwitches";

export const metadata: Metadata = { title: "Perdi o acesso ao meu e-mail | GestaraHub" };

/** Texto pronto do pedido: so os campos, nada preenchido (pagina publica). */
const REQUEST_SUBJECT = "Trocar o e-mail de acesso";
const REQUEST_BODY = [
  "Olá, perdi o acesso ao e-mail da minha conta no GestaraHub.",
  "",
  "Meu nome:",
  "Nome do espaço:",
  "E-mail antigo:",
  "E-mail novo (este de onde estou escrevendo):",
].join("\n");

/**
 * Quem perdeu o acesso ao e-mail de login (10/12/2026, doc technical/17): o
 * "Esqueci minha senha" manda o link para o e-mail perdido e o "Fale com a
 * gente" so existe depois de entrar. Esta pagina so mostra o caminho: o dono ou
 * o gerente do espaco usa "Trocar e-mail" em Usuarios (12/12/2026); quem e o
 * responsavel escreve ao suporte pelo e-mail novo e o proprietario do
 * GestaraHub troca no painel. Publica: nao grava nada nem busca dados de ninguem.
 */
export default async function LostEmailPage() {
  const supportEmail = (await platformTexts())["contact.support_email"];
  const mailto = `mailto:${supportEmail}?subject=${encodeURIComponent(REQUEST_SUBJECT)}&body=${encodeURIComponent(REQUEST_BODY)}`;
  return (
    <PublicAuthShell title="Perdi o acesso ao meu e-mail" subtitle="Quem cuida do seu espaço troca para você.">
      <ol className="space-y-3 text-sm text-muted-foreground">
        <li>
          <span className="font-medium text-foreground">1. Fale com o responsável</span> pelo seu espaço.
        </li>
        <li>
          <span className="font-medium text-foreground">2. Passe o e-mail novo.</span> A troca é feita em Usuários.
        </li>
        <li>
          <span className="font-medium text-foreground">3. Abra o convite</span> que chega no e-mail novo e crie a senha.
        </li>
      </ol>
      <div className="space-y-2 border-t pt-4">
        <p className="text-sm text-muted-foreground">
          É o responsável pelo espaço? Escreva do e-mail novo para{" "}
          <span className="break-words font-medium text-foreground">{supportEmail}</span>.
        </p>
        <Button asChild variant="outline" className="w-full gap-2">
          <a href={mailto}>
            <Mail className="size-4" aria-hidden />
            Escrever para o suporte
          </a>
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        <Link href="/login" className="font-medium text-foreground hover:underline">
          Voltar para o login
        </Link>
      </p>
    </PublicAuthShell>
  );
}
