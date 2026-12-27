import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { serviceOfferings } from "../../content/services";
import { publicCoverSrc, readCoverMap } from "../../lib/studio/site-covers";

export const instant = false;

export const metadata: Metadata = {
  title: "Packages & Services | Dusk & Dawn Events",
  description: "Wedding photography, cinematography, and celebration coverage by Dusk & Dawn Events.",
};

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
              <h2>{service.name}</h2>
              <p>{service.description}</p>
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
