import type { Metadata } from "next";
import Link from "next/link";
import { businessDetails, contact } from "../../content/site";

export const metadata: Metadata = {
  title: "Privacy Policy | Dusk & Dawn Events",
  description: "How the Dusk & Dawn Events website handles information from the contact form.",
};

export default function PrivacyPolicyPage() {
  const hasPhone = contact.phoneE164.length > 0;

  return (
    <main className="inner-page policy-page">
      <header className="policy-intro">
        <p className="eyebrow">Dusk & Dawn Events</p>
        <h1>Privacy Policy</h1>
        <p>This page describes how this website handles information. It is not a certified legal document.</p>
      </header>

      <div className="policy-body">
        <section>
          <h2>The enquiry form</h2>
          <p>
            The contact page asks for a name, phone number, email address, event location, and a note about the celebration. Every field is required before the form can be sent.
          </p>
          <p>
            Sending the form does not pass those details to a server, an email service, or a database. The page only shows a thank-you message in the browser. Refreshing the page clears it. Nothing from that form is kept by the website.
          </p>
        </section>

        <section>
          <h2>Phone and WhatsApp</h2>
          {hasPhone ? (
            <p>
              The phone button uses <a href={contact.phoneHref}>{contact.phoneDisplay}</a>. The WhatsApp button opens{" "}
              <a href={contact.whatsappHref} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>{" "}
              for the same number. A call or a chat is handled by your phone or by WhatsApp, not by this website.
            </p>
          ) : (
            <p>
              The phone and WhatsApp buttons are on the site, and the contact page has the same links. A business number has not been added here yet. Until it is saved in the site settings, this page does not publish one.
            </p>
          )}
        </section>

        <section>
          <h2>Pages that leave this website</h2>
          <p>
            The footer links to the Instagram profile{" "}
            <a href={contact.instagramHref} target="_blank" rel="noopener noreferrer">
              duskndawnevents
            </a>
            . That link opens in a new tab. Instagram has its own privacy policy, and this website does not receive an account of what you do there.
          </p>
        </section>

        <section>
          <h2>Cookies and analytics</h2>
          <p>
            This project does not include an analytics tool or an advertising service. The typefaces and photographs are served with the website. A short-lived cookie is stored only while the Instagram account is being connected, so that sign-in can be checked. It is not used to follow visitors around the site.
          </p>
        </section>

        <section>
          <h2>How long information is kept</h2>
          <p>
            The enquiry form does not store a message, so there is no retention period for it. If the form is later connected to email or another service, this page should be updated to say where those messages go and how long they are kept.
          </p>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Questions about this page can be sent through the{" "}
            <Link href="/contact">contact form</Link>.
            {businessDetails.email ? (
              <>
                {" "}
                You can also write to <a href={`mailto:${businessDetails.email}`}>{businessDetails.email}</a>.
              </>
            ) : (
              <> An email address for privacy questions has not been added yet.</>
            )}
            {businessDetails.address ? ` ${businessDetails.name} is at ${businessDetails.address}.` : " A business address has not been added yet."}
          </p>
        </section>
      </div>
    </main>
  );
}
