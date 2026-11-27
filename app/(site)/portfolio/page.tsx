import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { portfolioCategories } from "../../content/site";

export const metadata: Metadata = {
  title: "Portfolio | Dusk & Dawn Events",
  description: "Pre and post wedding, wedding, bride, groom, and couple photographs by Dusk & Dawn Events.",
};

export default function PortfolioPage() {
  return (
    <main className="inner-page folio-page">
      <header className="folio-intro">
        <h1>Our Portfolio</h1>
        <p className="folio-kicker">Where every frame tells a story</p>
        <p>
          Five chapters from a wedding day: the time before and after, the wedding itself, the bride, the groom, and the
          couple.
        </p>
      </header>

      <nav className="folio-grid" aria-label="Portfolio categories">
        {portfolioCategories.map((category) => {
          const cover = category.photos[0];

          return (
            <Link key={category.slug} className="folio-card" href={`/portfolio/${category.slug}`}>
              {cover ? (
                <>
                  <Image src={cover.src} alt="" fill sizes="(max-width: 767px) 90vw, 544px" style={{ objectFit: "cover" }} />
                  <span className="folio-card-scrim" aria-hidden="true" />
                </>
              ) : null}
              <h2>{category.label}</h2>
            </Link>
          );
        })}
      </nav>

      <nav className="story-links" aria-label="Continue">
        <div>
          <Link className="story-pill" href="/about">
            About us
          </Link>
          <span>Get to know us</span>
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
