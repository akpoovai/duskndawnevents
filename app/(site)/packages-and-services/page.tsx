import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { serviceOfferings } from "../../content/services";
import { pageMetadata } from "../../lib/seo/metadata";
import { marketingPathForPackageSlug } from "../../lib/seo/package-marketing-links";
import { publicCoverSrc, readCoverMap } from "../../lib/studio/site-covers";

export const instant = false;

export const metadata = pageMetadata({
  title: "Wedding Photography Packages & Services India | Dusk & Dawn Events",
  description:
    "Wedding photography, candid photography, cinematic films, pre-wedding and engagement packages. Explore services and enquire with Dusk & Dawn Events.",
  path: "/packages-and-services",
});

export default async function PackagesAndServicesPage() {
  await connection();
  const covers = await readCoverMap();
  return (
    <main className="inner-page services-page">
      <header className="services-intro">
        <h1>Packages &amp; Services</h1>
        <p className="services-lead">Photography and film for the celebrations that matter.</p>
        <p>Tell us about your day, and we will shape the coverage around it.</p>
      </header>

      <div className="services-grid">
        {serviceOfferings.map((service) => (
          <article className="services-card" key={service.slug}>
            <figure className="services-card-photo">
              <Image
                src={publicCoverSrc(`package-${service.slug}`, service.image.src, covers)}
                alt={service.image.alt}
                fill
                unoptimized={publicCoverSrc(`package-${service.slug}`, service.image.src, covers).startsWith("/api/")}
                quality={90}
                sizes="(max-width: 640px) 92vw, (max-width: 900px) 46vw, 32vw"
                style={{ objectFit: "cover", objectPosition: service.image.position ?? "center center" }}
              />
            </figure>
            <div className="services-card-copy">
              <h2>
                {marketingPathForPackageSlug(service.slug) ? (
                  <Link href={marketingPathForPackageSlug(service.slug)!}>{service.name}</Link>
                ) : (
                  service.name
                )}
              </h2>
              <p>{service.description}</p>
              {marketingPathForPackageSlug(service.slug) ? (
                <Link className="services-enquire" href={marketingPathForPackageSlug(service.slug)!}>
                  Learn more
                </Link>
              ) : null}
              <Link className="services-enquire" href={`/contact?service=${encodeURIComponent(service.slug)}`}>
                Enquire
              </Link>
            </div>
          </article>
        ))}
      </div>

      <section className="services-close">
        <p>Not sure where to begin?</p>
        <Link className="services-enquire" href="/contact">
          Send a general enquiry
        </Link>
      </section>
    </main>
  );
}
