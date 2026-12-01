import Image from "next/image";
import Link from "next/link";
import { about, connect, contact, footer, navLeft, navRight, selectedWorks, works, type SelectedWorkFrame } from "../content/site";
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

export function ConnectSection() {
  return (
    <section id="contact" className="connect">
      <Image src={connect.image.src} alt={connect.image.alt} fill sizes="100vw" className="connect-image" />
      <div className="connect-shade" aria-hidden="true" />
      <div className="connect-copy">
        <h1>{connect.title}</h1>
        <div className="connect-row">
          <p className="eyebrow connect-lead">{connect.lead}</p>
          <div className="connect-actions">
            <a className="button button--on-photo" href={connect.href}>
              {connect.cta}
            </a>
            <Link className="button button--on-photo button--enquire" href="/contact">
              Enquire
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export async function SiteFooter() {
  const links = [...navLeft, ...navRight];
  const year = 2026;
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
    <footer className="footer">
      <a className="eyebrow footer-insta-label" href={contact.instagramHref} target="_blank" rel="noopener noreferrer">
        {footer.instagramLabel}
      </a>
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
              <Image src={photo.src} alt={photo.alt} fill sizes="16vw" />
            </a>
          </li>
        ))}
      </ul>
      <a className="footer-handle" href={contact.instagramHref} target="_blank" rel="noopener noreferrer">
        {contact.instagramHandle}
      </a>
      <div className="socials">
        {contact.facebookHref ? (
          <a href={contact.facebookHref} aria-label="Facebook" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M14.5 8.5V6.8c0-.7.5-1 1.2-1H17V3h-2.2C12.2 3 11 4.4 11 6.6v1.9H9V11h2v10h3.5V11H17l.4-2.5h-2.9z" />
            </svg>
          </a>
        ) : null}
        <a href={contact.instagramHref} aria-label="Instagram" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M12 7.4A4.6 4.6 0 1 0 16.6 12 4.6 4.6 0 0 0 12 7.4zm0 7.6A3 3 0 1 1 15 12a3 3 0 0 1-3 3zm5.8-8.9a1.1 1.1 0 1 1-1.1-1.1 1.1 1.1 0 0 1 1.1 1.1zM12 4.8c-1.5 0-1.7 0-2.3.1a4.4 4.4 0 0 0-1.5.3 2.9 2.9 0 0 0-1.1 1.1 4.4 4.4 0 0 0-.3 1.5c-.1.6-.1.8-.1 2.2s0 1.6.1 2.3a4.4 4.4 0 0 0 .3 1.5 2.9 2.9 0 0 0 1.1 1.1 4.4 4.4 0 0 0 1.5.3c.6.1.8.1 2.3.1s1.7 0 2.3-.1a4.4 4.4 0 0 0 1.5-.3 2.9 2.9 0 0 0 1.1-1.1 4.4 4.4 0 0 0 .3-1.5c.1-.7.1-.8.1-2.3s0-1.6-.1-2.2a4.4 4.4 0 0 0-.3-1.5 2.9 2.9 0 0 0-1.1-1.1 4.4 4.4 0 0 0-1.5-.3c-.6-.1-.8-.1-2.3-.1zm0-1.6c1.5 0 1.7 0 2.3.1a6 6 0 0 1 2 .4 4.5 4.5 0 0 1 2.6 2.6 6 6 0 0 1 .4 2c0 .6.1.8.1 2.3s0 1.7-.1 2.3a6 6 0 0 1-.4 2 4.5 4.5 0 0 1-2.6 2.6 6 6 0 0 1-2 .4c-.6 0-.8.1-2.3.1s-1.7 0-2.3-.1a6 6 0 0 1-2-.4 4.5 4.5 0 0 1-2.6-2.6 6 6 0 0 1-.4-2c0-.6-.1-.8-.1-2.3s0-1.7.1-2.3a6 6 0 0 1 .4-2 4.5 4.5 0 0 1 2.6-2.6 6 6 0 0 1 2-.4c.6 0 .8-.1 2.3-.1z" />
          </svg>
        </a>
        {contact.youtubeChannelHref ? (
          <a href={contact.youtubeChannelHref} aria-label="YouTube" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M23 12.2s0-3.2-.4-4.6a3 3 0 0 0-2.1-2.1C18.9 5 12 5 12 5s-6.9 0-8.5.5a3 3 0 0 0-2.1 2.1C1 9 1 12.2 1 12.2s0 3.2.4 4.6a3 3 0 0 0 2.1 2.1C5.1 19.4 12 19.4 12 19.4s6.9 0 8.5-.5a3 3 0 0 0 2.1-2.1c.4-1.4.4-4.6.4-4.6zM9.8 15.5v-6.6l6.3 3.3z" />
            </svg>
          </a>
        ) : null}
      </div>
      <div className="footer-bar">
        <p className="copyright">
          <span>© {year}</span>
          <span>{footer.copyright}</span>
        </p>
        <ul className="footer-nav">
          {links.map((item) => (
            <li key={item.label}>
              <Link href={item.href}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </div>
      <p className="footer-privacy">
        <Link href={footer.privacy.href}>{footer.privacy.label}</Link>
      </p>
    </footer>
  );
}
