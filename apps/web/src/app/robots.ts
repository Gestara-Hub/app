import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

/**
 * Regras para crawlers (Googlebot, Bingbot etc.).
 * Permite apenas paginas publicas de marketing e bloqueia rotas autenticadas,
 * transacionais (/p/, /consent/) e endpoints de API.
 *
 * As telas de entrada (login, convite, senha, 2FA) ficam FORA do disallow de
 * proposito: o layout (auth) manda `noindex`, e o Google so ve esse noindex se
 * puder ler a pagina. Bloqueadas aqui, o /login seguia no Google com texto velho.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = SITE_URL.replace(/\/$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/para/", "/privacy", "/terms"],
        disallow: [
          "/api/",
          "/p/",
          "/consent/",
          "/launch",
          "/setup/",
          "/dashboard",
          "/classes",
          "/clients",
          "/finance",
          "/schedule",
          "/appointments",
          "/services",
          "/events",
          "/certificates",
          "/communication",
          "/online-payments",
          "/reports",
          "/settings",
          "/team",
          "/users",
          "/audit",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
