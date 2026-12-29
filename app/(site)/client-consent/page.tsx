import Link from "next/link";
import { PolicyDocument } from "../../components/policy-document";
import { pageMetadata } from "../../lib/seo/metadata";

export const metadata = pageMetadata({
  title: "Client Consent & Media Usage | Dusk & Dawn Events",
  description: "Separate consent for Dusk & Dawn Events to use selected wedding photographs and videos for promotion.",
  path: "/client-consent",
});

export default function ClientConsentPage() {
  return (
    <PolicyDocument
      title="Client Consent & Media Usage"
      lede="Promotional use of photographs and videos is separate from the booking. This page is not a certified legal document."
    >
      <section>
        <h2>Service delivery and promotional use</h2>
        <p>
          Photographs and videos made for a booking are delivered as part of the agreed service. Displaying selected
          photographs or videos from the event on the website, portfolio, social media, advertisements, or other promotional
          materials is a different use.
        </p>
        <p>
          A booking, an enquiry, or an advance payment is not permission to publish those photographs or videos. Promotional
          use is not treated as automatic acceptance of the general booking terms.
        </p>
      </section>
      <section>
        <h2>Where consent can apply</h2>
        <p>
          Clients may separately provide consent for Dusk & Dawn Events to display selected photographs or videos from their
          event on the website, portfolio, social media, advertisements, or other promotional materials.
        </p>
        <p>
          That permission should be a clear consent given for this purpose. The enquiry form and the booking conditions do not
          record it. Booking terms remain on the <Link href="/terms-and-conditions">Terms & Conditions</Link> page.
        </p>
      </section>
      <section>
        <h2>What is not yet collected here</h2>
        <p>
          This website does not yet include a separate consent choice on the enquiry form. Until that choice exists, promotional
          permission is not collected through the form and should not be assumed.
        </p>
      </section>
    </PolicyDocument>
  );
}
