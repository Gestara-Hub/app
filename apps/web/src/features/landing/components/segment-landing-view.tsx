"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { SEGMENT_ICONS } from "@/lib/business-segment-icons";
import { trackEvent } from "@/lib/analytics";
import { LandingHeader } from "./landing-header";
import { LandingFooter } from "./landing-footer";
import {
  SEGMENT_LANDING_PAGES,
  type SegmentLandingPage,
} from "../seo/segment-pages";

export function SegmentLandingView({
  segment,
  signedIn = false,
}: {
  segment: SegmentLandingPage;
  signedIn?: boolean;
}) {
  const Icon = SEGMENT_ICONS[segment.segmentId];
  const otherSegments = SEGMENT_LANDING_PAGES.filter((item) => item.slug !== segment.slug);
  const ctaHref = signedIn ? "/dashboard" : "/#cadastro";
  const ctaLabel = signedIn ? "Ir para o painel" : "Criar conta grátis";

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased selection:bg-primary/20 selection:text-primary">
      <LandingHeader signedIn={signedIn} />

      <main className="flex-1">
        {/* Hero da area */}
        <section className="relative overflow-hidden pt-10 pb-16 md:pt-16 md:pb-24">
          <div
            className="pointer-events-none absolute -top-40 left-1/2 -z-10 h-[440px] w-[760px] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl dark:bg-primary/15"
            aria-hidden="true"
          />

          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-8">
            {/* Breadcrumb semantico */}
            <nav
              aria-label="Navegação estrutural"
              className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground"
            >
              <Link href="/" className="hover:text-foreground transition-colors">
                Início
              </Link>
              <ChevronRight className="size-3.5" aria-hidden />
              <Link href="/#areas" className="hover:text-foreground transition-colors">
                Áreas
              </Link>
              <ChevronRight className="size-3.5" aria-hidden />
              <span className="font-medium text-foreground">{segment.shortLabel}</span>
            </nav>

            <div className="mx-auto max-w-3xl text-center space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shadow-2xs">
                <Icon className="size-3.5" aria-hidden />
                <span>{segment.badge} • Plano grátis</span>
              </div>

              <h1 className="text-balance text-3xl font-extrabold tracking-tight sm:text-5xl text-foreground leading-[1.15]">
                {segment.headline}
              </h1>

              <p className="mx-auto max-w-2xl text-pretty text-sm sm:text-base md:text-lg text-muted-foreground">
                {segment.subtitle}
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Button asChild className="w-full sm:w-auto px-8 text-sm font-semibold shadow-md gap-2">
                  <Link
                    href={ctaHref}
                    onClick={() =>
                      trackEvent("landing_signup_cta_clicked", {
                        placement: `segment_hero_${segment.slug}`,
                      })
                    }
                  >
                    <span>{ctaLabel}</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full sm:w-auto px-6 text-sm font-medium">
                  <Link href="/#o-sistema">Ver o sistema por dentro</Link>
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
                  Sem cartão de crédito
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
                  Sem limite de alunos ou turmas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
                  Chamada direto no celular
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Dores resolvidas */}
        <section className="border-t border-border/40 bg-muted/20 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="mx-auto max-w-2xl text-center space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Rotina simplificada
              </span>
              <h2 className="text-2xl font-extrabold sm:text-3xl text-foreground">
                Chega de perder tempo com caderno e planilha
              </h2>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {segment.pains.map((pain) => (
                <article
                  key={pain.title}
                  className="rounded-2xl border border-border/80 bg-card p-6 space-y-2.5 shadow-2xs"
                >
                  <h3 className="text-base font-bold text-foreground">{pain.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{pain.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Recursos para o segmento */}
        <section className="border-t border-border/40 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="mx-auto max-w-2xl text-center space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Tudo em um só lugar
              </span>
              <h2 className="text-2xl font-extrabold sm:text-3xl text-foreground">
                Feito para a rotina de {segment.shortLabel.toLowerCase()}
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {segment.highlights.map((item) => (
                <article
                  key={item.title}
                  className="rounded-2xl border border-border/80 bg-card/60 p-6 space-y-2 shadow-2xs"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-foreground">{item.title}</h3>
                      <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ do segmento */}
        <section className="border-t border-border/40 bg-muted/20 py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Dúvidas comuns
              </span>
              <h2 className="text-2xl font-extrabold sm:text-3xl text-foreground">
                Perguntas frequentes sobre gestão de {segment.shortLabel.toLowerCase()}
              </h2>
            </div>

            <Accordion type="single" collapsible className="space-y-3">
              {segment.faqs.map((faq, idx) => (
                <AccordionItem
                  key={faq.question}
                  value={`segment-faq-${idx}`}
                  className="rounded-xl border border-border/80 bg-card px-5 border-b-border hover:border-primary/30 transition-colors"
                >
                  <AccordionTrigger className="py-4 text-left text-sm font-semibold hover:no-underline text-foreground cursor-pointer">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* CTA final */}
        <section className="border-t border-border/40 py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-3xl border border-primary/20 bg-primary/5 p-8 sm:p-10 text-center space-y-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Sparkles className="size-3.5" aria-hidden />
                <span>Comece em 2 minutos</span>
              </div>
              <h2 className="text-2xl font-extrabold sm:text-3xl text-foreground">
                Organize suas turmas e mensalidades hoje mesmo
              </h2>
              <p className="mx-auto max-w-xl text-sm sm:text-base text-muted-foreground">
                Crie sua conta grátis no GestaraHub, escolha a área de {segment.badge.toLowerCase()} e já comece com tudo pronto para usar.
              </p>
              <Button asChild size="lg" className="gap-2 px-8 font-semibold shadow-md">
                <Link
                  href={ctaHref}
                  onClick={() =>
                    trackEvent("landing_signup_cta_clicked", {
                      placement: `segment_bottom_${segment.slug}`,
                    })
                  }
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Linkagem interna entre nichos */}
        <section className="border-t border-border/40 bg-muted/10 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
            <h2 className="text-center text-lg font-bold text-foreground">
              Outras áreas atendidas pelo GestaraHub
            </h2>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {otherSegments.map((item) => (
                <Link
                  key={item.slug}
                  href={`/para/${item.slug}`}
                  className="rounded-full border border-border/80 bg-card px-4 py-2 text-xs sm:text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {item.shortLabel}
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
