import type { Metadata } from "next";
import { buildHomeJsonLd, JsonLdScript, LandingView } from "@/features/landing";
import { getCurrentUser } from "@/features/auth/get-current-user";
import { platformTexts } from "@/services/server/platformSwitches";
import {
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_SEO_TITLE,
} from "@/config/site";

const title = `${SITE_NAME} | ${SITE_SEO_TITLE}`;

export const metadata: Metadata = {
  title,
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  robots: { index: true, follow: true },
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: SITE_NAME,
    title,
    description: SITE_DESCRIPTION,
    url: "/",
  },
  twitter: { card: "summary_large_image", title, description: SITE_DESCRIPTION },
};

// Quem ja entrou ve "Ir para o painel" em vez do cadastro (ONB-32): um novo
// cadastro trocava o nome e o e-mail do dono atual.
export default async function LandingPage() {
  const [user, texts] = await Promise.all([getCurrentUser(), platformTexts()]);
  return (
    <>
      <JsonLdScript
        data={buildHomeJsonLd({ supportEmail: texts["contact.support_email"], instagramUrl: texts["contact.instagram_url"] })}
      />
      <LandingView signedInName={user?.name} />
    </>
  );
}
