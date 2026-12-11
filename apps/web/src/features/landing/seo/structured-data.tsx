import {
  COMPANY_NAME,
  INSTAGRAM_URL,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_SEO_TITLE,
  SITE_URL,
  SUPPORT_EMAIL,
} from "@/config/site";
import { LANDING_FAQS, type LandingFaqItem } from "./landing-faqs";

function normalizedBaseUrl(): string {
  return SITE_URL.replace(/\/$/, "");
}

function buildFaqSchema(faqs: readonly LandingFaqItem[]) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

/**
 * Dados estruturados (Schema.org JSON-LD) da pagina inicial:
 * Organization + WebSite + SoftwareApplication + FAQPage.
 */
/** `contact`: o do painel admin (10/12/2026); sem ele, os padroes do codigo. */
export function buildHomeJsonLd(
  contact: { supportEmail: string; instagramUrl: string } = { supportEmail: SUPPORT_EMAIL, instagramUrl: INSTAGRAM_URL },
): Record<string, unknown> {
  const baseUrl = normalizedBaseUrl();

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${baseUrl}/#organization`,
        name: SITE_NAME,
        legalName: COMPANY_NAME,
        url: baseUrl,
        logo: `${baseUrl}/icons/apple-touch-icon.png`,
        email: contact.supportEmail,
        sameAs: [contact.instagramUrl],
      },
      {
        "@type": "WebSite",
        "@id": `${baseUrl}/#website`,
        name: SITE_NAME,
        url: baseUrl,
        inLanguage: "pt-BR",
        publisher: { "@id": `${baseUrl}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${baseUrl}/#software`,
        name: SITE_NAME,
        alternateName: SITE_SEO_TITLE,
        applicationCategory: "BusinessApplication",
        applicationSubCategory: "Sistema de gestão de turmas e alunos",
        operatingSystem: "Web, iOS, Android",
        inLanguage: "pt-BR",
        url: baseUrl,
        description: SITE_DESCRIPTION,
        publisher: { "@id": `${baseUrl}/#organization` },
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "BRL",
          description: "Plano grátis sem limite de alunos ou turmas e sem cartão de crédito.",
        },
        featureList: [
          "Gestão de turmas e grade de horários",
          "Chamada e controle de presença pelo celular",
          "Controle de mensalidades, cursos fechados e pacotes de aulas",
          "Cobrança via Pix e cartão com baixa automática",
          "Evolução de alunos por faixas, níveis, módulos ou fases",
          "Repasse de professores e controle financeiro",
        ],
      },
      buildFaqSchema(LANDING_FAQS),
    ],
  };
}

export interface SegmentJsonLdInput {
  slug: string;
  breadcrumbName: string;
  seoTitle: string;
  metaDescription: string;
  features: readonly string[];
  faqs: readonly LandingFaqItem[];
}

/**
 * Dados estruturados (Schema.org JSON-LD) das paginas de nicho (/para/[slug]):
 * BreadcrumbList + SoftwareApplication + FAQPage especifico da area.
 */
export function buildSegmentJsonLd(segment: SegmentJsonLdInput): Record<string, unknown> {
  const baseUrl = normalizedBaseUrl();
  const pageUrl = `${baseUrl}/para/${segment.slug}`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: SITE_NAME,
            item: baseUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: segment.breadcrumbName,
            item: pageUrl,
          },
        ],
      },
      {
        "@type": "SoftwareApplication",
        name: `${SITE_NAME} — ${segment.breadcrumbName}`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, iOS, Android",
        inLanguage: "pt-BR",
        url: pageUrl,
        description: segment.metaDescription,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "BRL",
          description: "Plano grátis sem limite de alunos ou turmas.",
        },
        featureList: [...segment.features],
      },
      buildFaqSchema(segment.faqs),
    ],
  };
}

/**
 * Renderiza JSON-LD com escape seguro de `<` (recomendacao oficial do Next.js)
 * para evitar quebra de tag `<script>`.
 */
export function JsonLdScript({ data }: { data: Record<string, unknown> }) {
  const serialized = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serialized }}
    />
  );
}
