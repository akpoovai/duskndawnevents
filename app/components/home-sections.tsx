import Image from "next/image";
import Link from "next/link";
import { about, businessDetails, contact, footer, navLeft, navRight, selectedWorks, works, type SelectedWorkFrame } from "../content/site";
import { loadInstagramGallery } from "../lib/instagram";
import { TestimonialSlider } from "./testimonial-slider";
import { WorksMasonry } from "./works-masonry";

export function AboutSection() {
  const [small, large] = about.photos;

  return (
    <section id="about" className="about">
      <div className="about-grid">
        <figure className="about-photo about-photo--small">
          <Image
            src={small.src}
            alt={small.alt}
            fill
            sizes="(max-width: 991px) 100vw, 640px"
            style={{ objectFit: "cover", objectPosition: small.position }}
          />
        </figure>
        <figure className="about-photo about-photo--large">
          <Image
            src={large.src}
            alt={large.alt}
            fill
            sizes="(max-width: 991px) 90vw, 800px"
            style={{ objectFit: "cover", objectPosition: large.position }}
          />
        </figure>
        <div className="about-copy">
          <p className="eyebrow">{about.eyebrow}</p>
          <h2>{about.title}</h2>
          <p className="body-copy">{about.body}</p>
          <Link className="button" href={about.href}>
            {about.cta}
          </Link>
        </div>
      </div>
    </section>
  );
}

export function WorksSection({
  title = works.title,
  frames = selectedWorks,
  showCta = false,
  titleAs = "h2",
}: {
  title?: string;
  frames?: SelectedWorkFrame[];
  showCta?: boolean;
  titleAs?: "h1" | "h2";
}) {
  const Title = titleAs;

  return (
    <section id="portfolio" className="works">
      <Title className="works-title">{title}</Title>
      <WorksMasonry frames={frames} />
      {showCta ? (
        <div className="works-action">
          <Link className="button" href={works.href}>
            {works.cta}
          </Link>
        </div>
      ) : null}
    </section>
  );
}

export function TestimonialsSection() {
  return (
    <section id="testimonials" className="testimonials" aria-label="Testimonials">
      <TestimonialSlider />
    </section>
  );
}

export async function InstagramSection() {
  const gallery = await loadInstagramGallery();
  const fallbackTiles = footer.instagramPhotos.map((photo) => ({
    key: photo.src,
    src: photo.src,
    alt: photo.alt,
    href: contact.instagramHref,
    remote: false,
  }));
  const liveTiles =
    gallery.source === "instagram"
      ? gallery.posts.map((post) => ({
          key: post.id,
          src: post.imageUrl,
          alt: post.alt,
          href: post.permalink,
          remote: true,
        }))
      : [];
  const tiles = liveTiles.length > 0 ? [...liveTiles, ...fallbackTiles].slice(0, 6) : fallbackTiles;

  return (
    <section className="footer-gallery" aria-labelledby="instagram-heading">
      <div className="footer-gallery-intro">
        <h2 id="instagram-heading">{footer.instagramHeading}</h2>
        <p>{footer.instagramDescription}</p>
      </div>
      <ul className="insta-grid">
        {tiles.map((photo) => (
          <li key={photo.key}>
            <a
              href={photo.href}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={photo.remote ? undefined : -1}
              aria-hidden={photo.remote ? undefined : true}
            >
              <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 900px) 32vw, 16vw" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SiteFooter() {
  const year = 2027;
  const links = [...navLeft, ...navRight];

  return (
    <footer className="footer">
      <div className="footer-panel">
        <div className="footer-brand-block">
          <Link href="/" className="footer-brand">
            {businessDetails.name}
          </Link>
          {contact.phoneE164 ? (
            <a className="footer-phone" href={contact.phoneHref}>
              {contact.phoneDisplay}
            </a>
          ) : null}
          <div className="footer-social">
            <a className="footer-instagram" href={contact.instagramHref} aria-label="Visit Dusk & Dawn Events on Instagram" target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <defs>
                  <linearGradient id="dusk-instagram" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#f9ce34" />
                    <stop offset="0.45" stopColor="#ee2a7b" />
                    <stop offset="1" stopColor="#6228d7" />
                  </linearGradient>
                </defs>
                <path className="ig-ink" fill="currentColor" fillRule="evenodd" d="M12 0C8.74 0 8.333.015 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.74 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
                <path className="ig-color" fill="url(#dusk-instagram)" fillRule="evenodd" d="M12 0C8.74 0 8.333.015 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.74 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
              </svg>
            </a>
            <a className="footer-gmail" href={contact.gmailHref} aria-label={`Email Dusk & Dawn Events at ${contact.gmailDisplay}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M1.6 18.2V7.35L6.1 10.7v9.55H3.45A1.85 1.85 0 0 1 1.6 18.2Z" />
                <path fill="#34A853" d="M17.9 20.25V10.7L22.4 7.35V18.2a1.85 1.85 0 0 1-1.85 1.85H17.9Z" />
                <path fill="#FBBC04" d="M17.9 10.7 22.4 7.35c0-1.48-1.7-2.32-2.88-1.44L17.9 7.05v3.65Z" />
                <path fill="#C5221F" d="M1.6 7.35 6.1 10.7V7.05L4.48 5.91C3.3 5.03 1.6 5.87 1.6 7.35Z" />
                <path fill="#EA4335" d="M6.1 7.05v3.65L12 15.05l5.9-4.35V7.05L12 11.48 6.1 7.05Z" />
              </svg>
            </a>
          </div>
        </div>
        <nav className="footer-nav-wrap" aria-label="Footer">
          <ul className="footer-nav">
            {links.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <ul className="footer-account">
          <li>
            <Link href="/client/login">Client Login</Link>
          </li>
          <li>
            <Link href="/admin/login">Admin Login</Link>
          </li>
          {footer.policies.map((item) => (
            <li key={item.href}>
              <Link href={item.href}>{item.label}</Link>
            </li>
          ))}
        </ul>
        <p className="copyright">
          © {year} {footer.copyright}
        </p>
      </div>
    </footer>
  );
}
