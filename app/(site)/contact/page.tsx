import type { Metadata } from "next";
import { Suspense } from "react";
import { ContactLocationSection } from "../../components/contact-location-section";
import { ContactReveal } from "../../components/contact-reveal";
import { EnquiryContactSection } from "../../components/enquiry-contact-section";
import { contact } from "../../content/site";

export const metadata: Metadata = {
  title: "Contact | Dusk & Dawn Events",
  description: "Contact Dusk & Dawn Events about wedding photography and films.",
};

export default function ContactPage() {
  return (
    <main className="inner-page reach-page">
      <section className="reach-layout" aria-label="Contact">
        <ContactReveal className="reach-intro">
          <p className="reach-kicker">Get in touch</p>
          <h1>Let&apos;s Create Something Timeless.</h1>
          <p className="reach-lead">
            Every beautiful celebration begins with a conversation. Tell us about your special day.
          </p>
          <ul className="reach-details">
            {contact.phoneE164 ? (
              <li>
                <span>Phone</span>
                <a href={contact.phoneHref}>{contact.phoneDisplay}</a>
              </li>
            ) : null}
            <li>
              <span>Instagram</span>
              <a href={contact.instagramHref} target="_blank" rel="noopener noreferrer">
                @duskndawnevents
              </a>
            </li>
            <li>
              <span>Email</span>
              <a href={contact.gmailHref}>{contact.gmailDisplay}</a>
            </li>
          </ul>
        </ContactReveal>

        <ContactReveal className="reach-panel">
          <Suspense fallback={<p className="reach-thanks">Loading enquiry form…</p>}>
            <EnquiryContactSection />
          </Suspense>
        </ContactReveal>
      </section>
      <ContactLocationSection />
    </main>
  );
}
