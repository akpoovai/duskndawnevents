import Link from "next/link";
import { marketingServicePages } from "../lib/seo/service-pages-content";

const whyChoose = [
  "Calm on-set direction so rituals and guests stay at ease.",
  "Photography and film planned together when you book both.",
  "Honest storytelling — posed family portraits plus unposed moments.",
  "Travel across India for hometown and destination weddings.",
];

export function SeoServicesSection() {
  return (
    <section className="seo-home-block" aria-labelledby="home-services-heading">
      <div className="seo-home-block-inner">
        <p className="eyebrow">What we do</p>
        <h2 id="home-services-heading">Wedding photography &amp; films for Indian celebrations</h2>
        <p className="body-copy">
          Dusk &amp; Dawn Events is a wedding photography and videography studio serving couples throughout India. From candid wedding photography and cinematic films to pre-wedding photoshoots and engagement coverage, we document the day you actually lived.
        </p>
        <ul className="seo-home-service-links">
          {marketingServicePages.map((page) => (
            <li key={page.path}>
              <Link href={page.path}>{page.h1}</Link>
            </li>
          ))}
        </ul>
        <p>
          <Link className="button" href="/packages-and-services">
            View packages
          </Link>
        </p>
      </div>
    </section>
  );
}

export function SeoCoverageSection() {
  return (
    <section className="seo-home-block seo-home-block--muted" aria-labelledby="home-coverage-heading">
      <div className="seo-home-block-inner">
        <h2 id="home-coverage-heading">India-wide wedding coverage</h2>
        <p className="body-copy">
          We are based in Tamil Nadu and travel for weddings and celebrations across India. Tell us your city and venue — we will confirm travel, crew size, and timeline in your enquiry reply. We do not publish city landing pages unless we can share real work and useful detail from that location.
        </p>
        <p>
          <Link href="/contact">Share your wedding date and location</Link>
        </p>
      </div>
    </section>
  );
}

export function SeoWhySection() {
  return (
    <section className="seo-home-block" aria-labelledby="home-why-heading">
      <div className="seo-home-block-inner">
        <h2 id="home-why-heading">Why couples choose Dusk &amp; Dawn Events</h2>
        <ul className="seo-home-list">
          {whyChoose.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>
          <Link className="button" href="/contact">
            Enquire about your wedding
          </Link>
        </p>
      </div>
    </section>
  );
}