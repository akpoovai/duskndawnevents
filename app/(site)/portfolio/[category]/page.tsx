import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FolioGallery } from "../../../components/folio-gallery";
import { portfolioCategories } from "../../../content/site";

type CategoryPageProps = {
  params: Promise<{ category: string }>;
};

export function generateStaticParams() {
  return portfolioCategories.map((category) => ({ category: category.slug }));
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { category } = await params;
  const match = portfolioCategories.find((item) => item.slug === category);

  if (!match) return { title: "Portfolio | Dusk & Dawn Events" };

  return {
    title: `${match.title} | Dusk & Dawn Events`,
    description: `${match.label} photographs by Dusk & Dawn Events.`,
  };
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

  return (
    <main className="inner-page folio-page">
      <header className="folio-category">
        <h1>{match.title}</h1>
      </header>
      {match.photos.length > 0 ? <FolioGallery photos={match.photos} /> : <p className="folio-empty">Photographs for this chapter will be added here.</p>}
    </main>
  );
}
