import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FolioGallery } from "../../../components/folio-gallery";
import { portfolioCategories } from "../../../content/site";
import { pageMetadata } from "../../../lib/seo/metadata";
import { resolveCategoryPhotos } from "../../../lib/studio/portfolio-gallery";
import { publicCoverSrc, readCoverMap } from "../../../lib/studio/site-covers";

export const instant = false;

type CategoryPageProps = {
  params: Promise<{ category: string }>;
};

export function generateStaticParams() {
  return portfolioCategories.map((category) => ({ category: category.slug }));
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { category } = await params;
  const match = portfolioCategories.find((item) => item.slug === category);

  if (!match) {
    return pageMetadata({
      title: "Portfolio | Dusk & Dawn Events",
      description: "Wedding and celebration photography portfolio by Dusk & Dawn Events.",
      path: "/portfolio/pre-post-wedding",
    });
  }

  return pageMetadata({
    title: `${match.title} | Wedding Portfolio | Dusk & Dawn Events`,
    description: `${match.label} wedding and celebration photographs by Dusk & Dawn Events across India.`,
    path: `/portfolio/${match.slug}`,
  });
}

export default function PortfolioCategoryPage({ params }: CategoryPageProps) {
  return (
    <Suspense fallback={<main className="inner-page folio-page" />}>
      <CategoryView params={params} />
    </Suspense>
  );
}

async function CategoryView({ params }: CategoryPageProps) {
  const { category } = await params;
  const match = portfolioCategories.find((item) => item.slug === category);

  if (!match) notFound();

  await connection();
  const covers = await readCoverMap();
  const resolved = await resolveCategoryPhotos(match.slug);
  const photos =
    resolved.length > 0
      ? [
          {
            src: publicCoverSrc(`portfolio-${match.slug}`, resolved[0].src, covers),
            alt: resolved[0].alt,
            width: resolved[0].width,
            height: resolved[0].height,
          },
          ...resolved.slice(1).map((photo) => ({
            src: photo.src,
            alt: photo.alt,
            width: photo.width,
            height: photo.height,
          })),
        ]
      : [];

  return (
    <main className="inner-page folio-page">
      <header className="folio-category">
        <h1>{match.title}</h1>
      </header>
      {photos.length > 0 ? <FolioGallery photos={photos} /> : <p className="folio-empty">Photographs for this chapter will be added here.</p>}
    </main>
  );
}
