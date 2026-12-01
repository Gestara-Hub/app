import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

/**
 * Regras para crawlers (Googlebot, Bingbot etc.).
 * Permite apenas paginas publicas de marketing e bloqueia rotas autenticadas,
 * transacionais (/p/, /consent/, /accept-invite/) e endpoints de API.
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
          "/accept-invite/",
          "/confirm-email/",
          "/forgot-password/",
          "/reset-password/",
          "/two-factor/",
          "/session-expired/",
          "/login",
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
