import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  buildSegmentJsonLd,
  getSegmentLandingBySlug,
  JsonLdScript,
  SEGMENT_LANDING_PAGES,
  SegmentLandingView,
} from "@/features/landing";
import { getCurrentUser } from "@/features/auth/get-current-user";
import { SITE_NAME } from "@/config/site";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return SEGMENT_LANDING_PAGES.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const segment = getSegmentLandingBySlug(slug);
  if (!segment) return {};

  const title = `${segment.seoTitle} | ${SITE_NAME}`;
  const canonicalPath = `/para/${segment.slug}`;

  return {
    title,
    description: segment.metaDescription,
    keywords: [...segment.keywords],
    robots: { index: true, follow: true },
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: SITE_NAME,
      title,
      description: segment.metaDescription,
      url: canonicalPath,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: segment.metaDescription,
    },
  };
}

export default async function SegmentSeoPage({ params }: PageProps) {
  const { slug } = await params;
  const segment = getSegmentLandingBySlug(slug);
  if (!segment) notFound();

  const user = await getCurrentUser();
  const jsonLd = buildSegmentJsonLd({
    slug: segment.slug,
    breadcrumbName: segment.shortLabel,
    seoTitle: segment.seoTitle,
    metaDescription: segment.metaDescription,
    features: segment.highlights.map((item) => item.title),
    faqs: segment.faqs,
  });

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <SegmentLandingView segment={segment} signedIn={Boolean(user)} />
    </>
  );
}
