import type { MetadataRoute } from "next";
import { LEGAL_UPDATED_AT, SITE_URL } from "@/config/site";
import { SEGMENT_LANDING_PAGES } from "@/features/landing";

function parseBrDate(dateBr: string): Date {
  const [day, month, year] = dateBr.split("/").map(Number);
  if (!day || !month || !year) return new Date();
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Mapa de URLs publicas para indexacao no Google Search Console e demais buscadores.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = SITE_URL.replace(/\/$/, "");
  const now = new Date();
  const legalDate = parseBrDate(LEGAL_UPDATED_AT);

  const segmentEntries: MetadataRoute.Sitemap = SEGMENT_LANDING_PAGES.map((segment) => ({
    url: `${baseUrl}/para/${segment.slug}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.85,
  }));

  return [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    ...segmentEntries,
    {
      url: `${baseUrl}/terms`,
      lastModified: legalDate,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: legalDate,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
