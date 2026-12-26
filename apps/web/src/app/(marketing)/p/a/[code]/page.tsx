import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import type { PublicStudentSignupView } from "@gestarahub/contracts";
import logoLightImage from "@/assets/logo-light.svg";
import logoDarkImage from "@/assets/logo-dark.svg";
import { PublicLegalFooter } from "@/components/shared/public-legal-footer";
import { loadPublicStudentSignup } from "@/services/server/studentSignupLink";
import { StudentSignupForm } from "./student-signup-form";

/**
 * Cadastro do aluno pelo link (doc product/34): publica, sem login. Mostra so o
 * nome do espaco; o formulario nao vem preenchido e so cria cadastros novos.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const view = await loadPublicStudentSignup(code);
  const title = view ? `Cadastro · ${view.organizationName}` : "Cadastro | GestaraHub";
  return {
    title,
    description: view ? `Preencha o seu cadastro em ${view.organizationName}.` : undefined,
    robots: { index: false, follow: false },
    openGraph: { title, description: "Preencha o cadastro do aluno." },
  };
}

const CLOSED_TEXT: Record<NonNullable<PublicStudentSignupView["closedReason"]>, string> = {
  used: "Este link já foi usado. Se precisar cadastrar outra pessoa, peça um novo link ao espaço.",
  expired: "Este link venceu. Peça um novo ao espaço.",
  canceled: "Este link foi cancelado. Peça um novo ao espaço.",
  plan: "Este link não está disponível. Fale com o espaço.",
};

export default async function StudentSignupPage({ params }: Props) {
  const { code } = await params;
  const view = await loadPublicStudentSignup(code);
  if (!view) notFound();

  return (
    <div className="flex min-h-screen flex-col items-center bg-muted px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Image src={logoLightImage} alt="GestaraHub" className="h-9 w-auto dark:hidden" priority />
          <Image src={logoDarkImage} alt="GestaraHub" className="hidden h-9 w-auto dark:block" priority />
        </div>

        <div className="rounded-2xl border border-border bg-card shadow-sm">
          <div className="space-y-1 border-b border-border p-6">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cadastro de aluno</p>
            <h1 className="min-w-0 break-words text-xl font-semibold text-foreground">{view.organizationName}</h1>
          </div>
          <div className="p-6">
            {view.open ? (
              <StudentSignupForm view={view} />
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                <Clock className="mt-0.5 size-5 shrink-0" aria-hidden />
                <p>{CLOSED_TEXT[view.closedReason ?? "expired"]}</p>
              </div>
            )}
          </div>
        </div>

        <PublicLegalFooter />
      </div>
    </div>
  );
}
