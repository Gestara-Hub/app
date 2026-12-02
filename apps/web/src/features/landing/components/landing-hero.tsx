"use client";

import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import { TypewriterText } from "./typewriter-text";

export function LandingHero() {
  return (
    <section className="relative overflow-hidden pt-12 pb-20 md:pt-20 md:pb-28">
      {/* Background radial gradients */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 -z-10 h-[500px] w-[800px] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl dark:bg-primary/15"
        aria-hidden="true"
      />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center space-y-6">
          {/* Pill announcement badge */}
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shadow-2xs backdrop-blur-sm">
            <Sparkles className="size-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Plano grátis • Sem cartão de crédito</span>
          </div>

          {/* Headline limpa e objetiva */}
          <h1 className="text-balance text-3xl font-extrabold tracking-tight sm:text-5xl md:text-6xl text-foreground leading-[1.15]">
            <span className="block text-balance">Chega de caderno e planilha.</span>
            <span className="block">Gestão simples para</span>
            <span className="sr-only">
              quem ensina: academias de luta, estúdios de pilates, aulas particulares, escolas de música, idiomas, dança e cursos livres.
            </span>
            <span aria-hidden="true" className="block text-primary">
              <TypewriterText
                words={[
                  "academias de luta.",
                  "estúdios de pilates.",
                  "aulas particulares.",
                  "escolas de música.",
                  "escolas de idiomas.",
                  "escolas de dança.",
                  "cursos de confeitaria.",
                  "cursos livres.",
                ]}
              />
            </span>
          </h1>

          {/* Subtitulo semantico: contexto imediato para o visitante e para buscadores */}
          <p className="mx-auto max-w-2xl text-pretty text-sm sm:text-base md:text-lg text-muted-foreground">
            Sistema de gestão de turmas, controle de alunos, chamada no celular e mensalidades com Pix de baixa automática — para aulas em grupo ou particulares.
          </p>

          {/* CTA Group */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button
              asChild
              className="w-full sm:w-auto px-8 text-sm font-semibold shadow-md gap-2"
            >
              <a href="#cadastro" onClick={() => trackEvent("landing_signup_cta_clicked", { placement: "hero" })}>
                <span>Criar conta grátis</span>
                <ArrowRight className="size-4" />
              </a>
            </Button>
            <Button
              asChild
              variant="outline"
              className="w-full sm:w-auto px-6 text-sm font-medium"
            >
              <a href="#o-sistema">Ver o sistema</a>
            </Button>
          </div>

          {/* Trust badges */}
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
              Em grupo ou aulas particulares
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
              Pix com baixa automática
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
              Chamada direta no celular
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
