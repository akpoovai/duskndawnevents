import { PolicyDocument } from "../../components/policy-document";
import { pageMetadata } from "../../lib/seo/metadata";

export const metadata = pageMetadata({
  title: "Cancellation & Refund Policy | Dusk & Dawn Events",
  description: "How Dusk & Dawn Events handles a confirmed booking, cancellation, postponement, and the advance payment.",
  path: "/cancellation-refund-policy",
});

export default function CancellationRefundPage() {
  return (
    <PolicyDocument
      title="Cancellation & Refund Policy"
      lede="These are the cancellation and refund conditions supplied by Dusk & Dawn Events. This page is not a certified legal document."
    >
      <section>
        <h2>Advance payment and reservation</h2>
        <p>
          Once a booking is confirmed and the advance payment is received, the advance amount is non-refundable because the
          date is reserved exclusively for the client and other bookings may be declined for the same date.
        </p>
      </section>
      <section>
        <h2>Cancellation, postponement, and written confirmation</h2>
        <p>
          Cancellation or postponement requests will be handled according to mutually agreed written terms and applicable law.
        </p>
      </section>
      <section>
        <h2>Exceptional circumstances</h2>
        <p>
          In circumstances beyond reasonable control, including severe weather, natural disasters, government restrictions,
          venue cancellation, accidents, or other unforeseen events, Dusk & Dawn Events and the client will discuss reasonable
          alternatives, including rescheduling or other appropriate adjustments.
        </p>
      </section>
    </PolicyDocument>
  );
}
