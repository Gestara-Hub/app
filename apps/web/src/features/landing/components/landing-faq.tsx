"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ScrollReveal } from "./scroll-reveal";
import { LANDING_FAQS } from "../seo/landing-faqs";

export function LandingFaq() {
  return (
    <section id="faq" className="scroll-mt-16 py-20">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-12">
        <ScrollReveal direction="up" distancePx={16} durationMs={450}>
          <div className="text-center space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Tire suas dúvidas
            </span>
            <h2 className="text-3xl font-extrabold sm:text-4xl text-foreground">
              Perguntas frequentes
            </h2>
          </div>
        </ScrollReveal>

        <ScrollReveal direction="up" distancePx={20} durationMs={500} delayMs={100}>
          <Accordion type="single" collapsible className="space-y-3">
            {LANDING_FAQS.map((faq, idx) => (
              <AccordionItem
                key={idx}
                value={`faq-${idx}`}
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
        </ScrollReveal>
      </div>
    </section>
  );
}
