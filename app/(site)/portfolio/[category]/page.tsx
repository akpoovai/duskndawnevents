import type { Metadata } from "next";
import Link from "next/link";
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
    title: `${match.label} | Dusk & Dawn Events`,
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
        <Link className="folio-back" href="/portfolio">
          Portfolio
        </Link>
        <h1>{match.label}</h1>
        {match.photos.length === 0 ? <p>Photographs for this chapter will be added here.</p> : null}
      </header>

      {match.photos.length > 0 ? <FolioGallery photos={match.photos} /> : null}

      <nav className="story-links" aria-label="Continue">
        <div>
          <Link className="story-pill" href="/portfolio">
            Portfolio
          </Link>
          <span>All categories</span>
        </div>
        <div>
          <Link className="story-pill" href="/contact">
            Contact us
          </Link>
          <span>Get in touch</span>
        </div>
      </nav>
    </main>
  );
}
