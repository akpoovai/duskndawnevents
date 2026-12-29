import Image from "next/image";
import Link from "next/link";
import { ContactReveal } from "../../components/contact-reveal";
import { pageMetadata } from "../../lib/seo/metadata";

export const metadata = pageMetadata({
  title: "About Dusk & Dawn Events | Wedding Photographers India",
  description:
    "Meet Dusk & Dawn Events — wedding photographers and filmmakers documenting Indian celebrations with calm direction and honest storytelling across India.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <main className="inner-page about-page">
      <header className="about-hero">
        <h1>About Us</h1>
        <div className="about-lead">
          <p>
            A wedding day is a long room of small truths. Someone is fastening a bangle. Someone is trying not to cry. The music starts before anyone is ready. Dusk & Dawn Events is there for that, with a camera and a quiet place to stand. We photograph and film the celebration so the people who love you can find themselves in it later: the glance across the aisle, the hands in the doorway, the table after the hall has emptied.
          </p>
          <p>
            We work closely, and we stay out of the way. Before the day we learn who will be with you, which rituals matter, and where you hope to breathe. On the day we notice rather than arrange. The photographs should feel like the celebration you actually had, not a version staged for a stranger.
          </p>
        </div>
      </header>

      <section className="about-story" aria-labelledby="about-story">
        <h2 id="about-story">Our Love for Keeping the Day: The Story of Dusk &amp; Dawn Events</h2>
        <p>
          The work grew from sitting with families through the long hours of a wedding. The light changes. An elder tells the same story twice. A cousin finds the groom fixing his veshti and laughs. Those are the frames we keep. Whether the gathering is a few rooms or a full hall, we want the record to be warm, precise, and yours.
        </p>
        <p>
          We travel across India for{" "}
          <Link href="/wedding-photography">wedding photography</Link>,{" "}
          <Link href="/wedding-videography">cinematic films</Link>, and{" "}
          <Link href="/pre-wedding-photography">pre-wedding sessions</Link>.{" "}
          <Link href="/contact">Tell us about your celebration</Link> when you are ready.
        </p>
      </section>

      <section className="about-founder" aria-labelledby="about-founder">
        <ContactReveal className="about-founder-portrait">
          <figure>
            <Image
              src="/images/founder/founder-sundar.webp.jpg"
              alt="Sundar S, founder of Dusk & Dawn Events, smiling in a black suit"
              width={3278}
              height={4096}
              sizes="(max-width: 860px) min(100vw - 40px, 520px), 460px"
            />
          </figure>
        </ContactReveal>

        <ContactReveal className="about-founder-copy">
          <p className="about-founder-eyebrow">Meet the Founder</p>
          <h2 id="about-founder">Sundar S</h2>
          <p className="about-founder-role">Founder · Photographer · Cinematographer</p>
          <div className="about-founder-bio">
            <p>
              With professional experience since 2018 and over 400 weddings documented, Sundar S is the creative force behind Dusk &amp; Dawn Events.
            </p>
            <p>
              Holding a Master&apos;s degree in Visual Communication and bringing international work experience from Singapore, he combines artistic vision, technical expertise and cinematic storytelling to capture genuine emotions and timeless moments.
            </p>
            <p>
              His passion for filmmaking earned him the Best Cinematographer Award for his short film, <cite>The Book</cite>.
            </p>
            <p>
              For Sundar, photography is more than a profession. It is about preserving emotions, celebrating love and creating memories that last a lifetime.
            </p>
          </div>
        </ContactReveal>
      </section>
    </main>
  );
}
