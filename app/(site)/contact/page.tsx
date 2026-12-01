import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { EnquiryContactSection } from "../../components/enquiry-contact-section";
import { connect, contact } from "../../content/site";

export const metadata: Metadata = {
  title: "Contact | Dusk & Dawn Events",
  description: "Contact Dusk & Dawn Events about wedding photography and films.",
};

export default function ContactPage() {
  return (
    <main className="inner-page reach-page">
      <div className="reach-layout">
        <figure className="reach-photo">
          <Image
            src={connect.image.src}
            alt={connect.image.alt || "A celebration photographed by Dusk & Dawn Events"}
            fill
            sizes="(max-width: 900px) 100vw, 46vw"
            style={{ objectFit: "cover" }}
          />
        </figure>
        <div className="reach-copy">
          <h1>Get in touch with us.</h1>
          <a className="reach-phone" href={contact.phoneHref}>
            {contact.phoneDisplay}
          </a>
          <p>{connect.lead}</p>
          <Suspense fallback={<p className="reach-thanks">Loading enquiry form…</p>}>
            <EnquiryContactSection />
          </Suspense>
          <div className="reach-meta">
            <div>
              <h2>E-mail</h2>
              <a href={contact.emailHref}>{contact.emailDisplay}</a>
            </div>
            <div>
              <h2>WhatsApp</h2>
              <a href={contact.whatsappHref} target="_blank" rel="noopener noreferrer">
                {contact.phoneDisplay}
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}