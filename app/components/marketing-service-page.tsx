import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "./json-ld";
import { breadcrumbJsonLd, serviceJsonLd } from "../lib/seo/json-ld";
import type { MarketingServicePage } from "../lib/seo/service-pages-content";

const CONTACT_SERVICE_SLUG: Record<string, string> = {
  "wedding-videography": "wedding-cinematography",
  "event-photography": "special-events",
};

function enquiryHref(page: MarketingServicePage) {
  const serviceSlug = CONTACT_SERVICE_SLUG[page.slug] ?? page.slug;
  return `/contact?service=${encodeURIComponent(serviceSlug)}`;
}

export function MarketingServicePageView({ page }: { page: MarketingServicePage }) {
  const portfolioHref = page.portfolioSlug ? `/portfolio/${page.portfolioSlug}` : "/portfolio/pre-post-wedding";

  return (
    <main className="inner-page services-page seo-service-page">
      <JsonLd
        data={[
          serviceJsonLd({
            name: page.h1,
            description: page.metaDescription,
            path: page.path,
          }),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: page.h1, path: page.path },
          ]),
        ]}
      />
      <header className="services-intro">
        <h1>{page.h1}</h1>
        <p className="services-lead">{page.lead}</p>
      </header>

      {page.sections.map((section) => (
        <section key={section.heading} className="seo-service-section" aria-labelledby={`${page.slug}-${section.heading}`}>
          <div className="seo-service-section-inner">
            <h2 id={`${page.slug}-${section.heading}`}>{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 48)}>{paragraph}</p>
            ))}
          </div>
        </section>
      ))}

      {page.portfolioPhotos.length > 0 ? (
        <section className="seo-service-gallery" aria-labelledby={`${page.slug}-gallery`}>
          <h2 id={`${page.slug}-gallery`}>Selected work</h2>
          <ul className="seo-service-gallery-grid">
            {page.portfolioPhotos.map((photo) => (
              <li key={photo.src}>
                <figure>
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    width={photo.width}
                    height={photo.height}
                    sizes="(max-width: 640px) 92vw, (max-width: 900px) 46vw, 24vw"
                    style={{ width: "100%", height: "auto" }}
                    loading="lazy"
                  />
                </figure>
              </li>
            ))}
          </ul>
          <p className="seo-service-gallery-more">
            <Link className="services-enquire" href={portfolioHref}>
              View portfolio
            </Link>
          </p>
        </section>
      ) : null}

      <section className="seo-service-related" aria-labelledby={`${page.slug}-related`}>
        <h2 id={`${page.slug}-related`}>Related services</h2>
        <ul>
          {page.relatedPaths.map((item) => (
            <li key={item.href}>
              <Link href={item.href}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </section>

      <footer className="services-close">
        <p>We photograph and film celebrations across India. Share your date, city, and plans — we will reply with availability and coverage options.</p>
        <Link className="button" href={enquiryHref(page)}>
          Enquire
        </Link>
      </footer>
    </main>
  );
}