import Link from "next/link";
import { PolicyDocument } from "../../components/policy-document";
import { contact } from "../../content/site";
import { pageMetadata } from "../../lib/seo/metadata";

export const metadata = pageMetadata({
  title: "Privacy Policy | Dusk & Dawn Events",
  description: "How Dusk & Dawn Events collects, stores, and uses information shared through the website and client galleries.",
  path: "/privacy-policy",
});

export default function PrivacyPolicyPage() {
  return (
    <PolicyDocument
      title="Privacy Policy"
      lede="This page describes how this website handles information. It is not a certified legal document."
    >
      <section>
        <h2>Personal information</h2>
        <p>
          Dusk & Dawn Events respects your privacy and is committed to protecting the personal information shared with us.
          Information such as your name, contact details, event date, venue, and booking information may be collected to provide
          photography and cinematography services. We do not sell or misuse client information and take reasonable measures to
          protect submitted data.
        </p>
      </section>
      <section>
        <h2>Enquiries</h2>
        <p>
          The contact form asks for your name, phone number, email address, event type, the services you are interested in, the
          event location, and a note about the celebration. An event date can be included when it is provided.
        </p>
        <p>
          A submitted enquiry is stored as a record in Firebase Firestore so the studio can read it and respond. Email
          notifications are not currently configured, so submitting the form does not send an email.
        </p>
      </section>
      <section>
        <h2>Bookings</h2>
        <p>
          If an enquiry becomes a booking, the details you provide are used to respond to you and to manage the agreed
          photography and film work. That can include the event date, venue, package, schedule, and the contact details needed
          to reach you about the booking.
        </p>
      </section>
      <section>
        <h2>Photographs, videos, and private galleries</h2>
        <p>
          Photographs and videos prepared for a client are kept for delivery of the booked service, including private gallery
          viewing, selections, and album preparation. A private gallery is available only after the client signs in, and a
          client can open their own gallery.
        </p>
        <p>
          Publishing selected photographs or videos for the website, portfolio, social media, or other promotion is a separate
          permission. It is described on the <Link href="/client-consent">Client Consent</Link> page. Sending an enquiry,
          confirming a booking, or paying an advance does not give that permission.
        </p>
      </section>
      <section>
        <h2>Links and cookies</h2>
        <p>
          The footer links to the Instagram profile{" "}
          <a href={contact.instagramHref} target="_blank" rel="noopener noreferrer">
            duskndawnevents
          </a>
          . That link opens in a new tab. Instagram has its own privacy policy. This website does not include an analytics or
          advertising tool. A short-lived cookie is stored only while the studio connects its own Instagram account. It is not
          used to follow visitors around the site.
        </p>
      </section>
      <section>
        <h2>How long information is kept</h2>
        <p>
          A retention period and a deletion process for enquiry records have not been set on this page. Those details will be
          added when they are confirmed.
        </p>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          Questions about your information can be sent through the <Link href="/contact">contact form</Link>, by email to{" "}
          <a href="mailto:duskndawnevents@gmail.com">duskndawnevents@gmail.com</a>, or by phone or WhatsApp on{" "}
          <a href="tel:9344131116">9344131116</a>. The studio address supplied with these details is 51, South street,
          Arippukottai 626101.
        </p>
      </section>
    </PolicyDocument>
  );
}
