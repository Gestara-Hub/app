import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock } from "lucide-react";
import logoLightImage from "@/assets/logo-light.svg";
import logoDarkImage from "@/assets/logo-dark.svg";
import { PublicLegalFooter } from "@/components/shared/public-legal-footer";
import { loadPublicSatisfactionSurvey } from "@/services/server/satisfactionSurveyPage";
import { SatisfactionSurveyForm } from "./satisfaction-survey-form";

/**
 * Pesquisa de satisfacao (doc product/37): publica, sem login. Mostra so o nome
 * do espaco e grava so a resposta deste convite.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export const metadata: Metadata = {
  title: "Pesquisa de satisfação | GestaraHub",
  robots: { index: false, follow: false },
};

export default async function SatisfactionSurveyPage({ params }: Props) {
  const { code } = await params;
  const view = await loadPublicSatisfactionSurvey(code);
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
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pesquisa de satisfação</p>
            <h1 className="min-w-0 break-words text-xl font-semibold text-foreground">{view.spaceName}</h1>
          </div>
          <div className="p-6">
            {view.status === "open" ? (
              <SatisfactionSurveyForm code={code} spaceName={view.spaceName} />
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                {view.status === "answered" ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
                ) : (
                  <Clock className="mt-0.5 size-5 shrink-0" aria-hidden />
                )}
                <p>{view.status === "answered" ? "Esta pesquisa já foi respondida. Obrigado!" : "O prazo desta pesquisa acabou."}</p>
              </div>
            )}
          </div>
        </div>

        <PublicLegalFooter />
      </div>
    </div>
  );
}
