import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { serviceOfferings } from "../../content/services";

export const metadata: Metadata = {
  title: "Packages & Services | Dusk & Dawn Events",
  description: "Wedding photography, cinematography, and celebration coverage by Dusk & Dawn Events.",
};

export default function PackagesAndServicesPage() {
  return (
    <main className="inner-page services-page">
      <header className="folio-intro">
        <h1>Packages &amp; Services</h1>
        <p className="folio-kicker">Photography and film for the celebrations that matter</p>
        <p>
          Every family celebrates differently. We do not ask you to pick from rigid packages — tell us about your day, and we
          will shape coverage around it.
        </p>
      </header>

      <div className="services-grid">
        {serviceOfferings.map((service) => (
          <article className="services-card" key={service.slug}>
            <figure className="services-card-photo">
              <Image src={service.image.src} alt={service.image.alt} fill sizes="(max-width: 767px) 90vw, 380px" style={{ objectFit: "cover" }} />
              <span className="folio-card-scrim" aria-hidden="true" />
            </figure>
            <div className="services-card-copy">
              <h2>{service.name}</h2>
              <p>{service.description}</p>
              <Link className="story-pill" href={`/contact?service=${encodeURIComponent(service.slug)}`}>
                Enquire about this service
              </Link>
            </div>
          </article>
        ))}
      </div>

      <section className="services-cta">
        <h2>Not sure which service you need?</h2>
        <p>Send us a general enquiry and we will guide you through photography, film, and album options.</p>
        <Link className="story-pill" href="/contact">
          Send a general enquiry
        </Link>
      </section>
    </main>
  );
}