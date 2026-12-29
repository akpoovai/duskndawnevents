import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingServicePageView } from "../../components/marketing-service-page";
import { pageMetadata } from "./metadata";
import { marketingServiceBySlug } from "./service-pages-content";

export function createMarketingServiceRoute(slug: string) {
  const resolved = marketingServiceBySlug(slug);
  if (!resolved) notFound();
  const page = resolved;

  const metadata: Metadata = pageMetadata({
    title: page.title,
    description: page.metaDescription,
    path: page.path,
  });

  function Page() {
    return <MarketingServicePageView page={page} />;
  }

  return { metadata, Page };
}