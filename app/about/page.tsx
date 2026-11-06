import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About | Dusk & Dawn Events",
  description: "How Dusk & Dawn Events photographs and films a wedding day.",
};

const founder = {
  name: "",
  portraitSrc: "",
  introduction: "",
  vision: "",
};

const questions = [
  {
    q: "What does wedding photography cost?",
    a: "The day decides the shape of the work. After we talk through the celebration, we prepare a quote for the photographs and the film. Two families rarely ask for the same thing, so the quote follows your day.",
  },
  {
    q: "How far ahead should we reserve the date?",
    a: "Write to us as soon as the date is certain. An early note keeps that day open and gives us time to learn how the celebration should feel.",
  },
  {
    q: "Do you travel for weddings?",
    a: "Yes. We photograph at home and away. When the celebration is in another town, travel becomes part of the plan we make with you.",
  },
  {
    q: "Will there be an album?",
    a: "Yes. The photographs are finished so you can keep them close, return to them, and pass them on. An album is part of how the day stays in the house.",
  },
  {
    q: "How many photographs will we receive?",
    a: "The set follows the length of the celebration. We would rather keep a true record of the day than promise a fixed count before we have stood in the room.",
  },
  {
    q: "When will the film be ready?",
    a: "The film follows the day and the music you choose for it. We agree the timing when we plan the work, and we tell you when it is ready to watch.",
  },
  {
    q: "When will the photographs be ready?",
    a: "We edit with care, then deliver the photographs once that work is finished. The timing is part of our conversation, so you know what to expect.",
  },
  {
    q: "How do we book?",
    a: "Use the contact page. Tell us the date, the place, and what the day should feel like. We will reply and arrange a time to talk before anything is reserved.",
  },
];

export default function AboutPage() {
  return (
    <main className="inner-page about-page">
      <header className="about-hero">
        <h1>About us</h1>
        <p>
          A wedding day is a long room of small truths. Someone is fastening a bangle. Someone is trying not to cry. The music starts before anyone is ready. Dusk & Dawn Events is there for that, with a camera and a quiet place to stand. We photograph and film the celebration so the people who love you can find themselves in it later: the glance across the aisle, the hands in the doorway, the table after the hall has emptied.
        </p>
        <p>
          We work closely, and we stay out of the way. Before the day we learn who will be with you, which rituals matter, and where you hope to breathe. On the day we notice rather than arrange. The photographs should feel like the celebration you actually had, not a version staged for a stranger.
        </p>
        <p className="about-kicker">Our love for keeping the day: the story of Dusk &amp; Dawn Events</p>
        <p>
          The work grew from sitting with families through the long hours of a wedding. The light changes. An elder tells the same story twice. A cousin finds the groom fixing his veshti and laughs. Those are the frames we keep. Dusk & Dawn Events is a wedding photography and filmmaking studio. We make photographs and a film of the day, edited with care, so you can live inside that morning again. Whether the gathering is a few rooms or a full hall, we want the record to be warm, precise, and yours.
        </p>
      </header>

      <section className="about-founder" aria-labelledby="about-founder">
        <figure className="about-founder-portrait">
          {founder.portraitSrc ? (
            <Image
              src={founder.portraitSrc}
              alt={founder.name ? `${founder.name}, founder of Dusk & Dawn Events` : "Founder of Dusk & Dawn Events"}
              fill
              sizes="(max-width: 800px) 70vw, 380px"
              style={{ objectFit: "cover", objectPosition: "center top" }}
            />
          ) : null}
        </figure>
        <div className="about-founder-copy">
          <h2 id="about-founder">About the founder</h2>
          {founder.name ? <p className="about-founder-name">{founder.name}</p> : null}
          {founder.introduction ? <p>{founder.introduction}</p> : null}
          {founder.vision ? <p>{founder.vision}</p> : null}
        </div>
      </section>

      <section className="about-faq" aria-labelledby="about-questions">
        <div className="about-faq-wrap">
          <h2 id="about-questions">Frequently asked questions</h2>
          <div className="about-faq-grid">
            {questions.map((item, index) => (
              <article key={item.q}>
                <h3>
                  {index + 1}. {item.q}
                </h3>
                <p>{item.a}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="about-stage" aria-label="Wedding photographs">
        <figure className="about-stage-side about-stage-side--left">
          <Image
            src="/images/selected works img/44.jpg"
            alt="Couple wearing floral garlands, foreheads touching"
            fill
            sizes="(max-width: 800px) 50vw, 221px"
            style={{ objectFit: "cover", objectPosition: "center" }}
          />
        </figure>
        <figure className="about-stage-side about-stage-side--right">
          <Image
            src="/images/selected works img/1 (1).jpg"
            alt="Couple seated on a stone wall in front of a temple tower"
            fill
            sizes="(max-width: 800px) 50vw, 221px"
            style={{ objectFit: "cover", objectPosition: "center" }}
          />
        </figure>
        <figure className="about-stage-main">
          <Image
            src="/images/Whydnd img/Whydnd2.jpg"
            alt="Couple sitting together on a misty beach"
            fill
            sizes="(max-width: 800px) 100vw, 552px"
          />
          <div className="about-stage-copy">
            <p>Let us keep the day with you. Tell us when it is, and we will take care of the photographs and the film.</p>
            <Link className="about-pill" href="/contact">
              Let&apos;s connect
            </Link>
          </div>
        </figure>
      </section>

      <nav className="about-continue" aria-label="Continue">
        <div>
          <Link className="about-pill" href="/portfolio">
            Portfolio
          </Link>
          <span>Explore our photography</span>
        </div>
        <div>
          <Link className="about-pill" href="/#testimonials">
            Testimonials
          </Link>
          <span>From the people we photograph</span>
        </div>
      </nav>
    </main>
  );
}
