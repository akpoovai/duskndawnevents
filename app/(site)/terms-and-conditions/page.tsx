import { PolicyDocument } from "../../components/policy-document";
import { pageMetadata } from "../../lib/seo/metadata";

export const metadata = pageMetadata({
  title: "Terms & Conditions | Dusk & Dawn Events",
  description: "Booking, payment, coverage, album, and delivery conditions for Dusk & Dawn Events.",
  path: "/terms-and-conditions",
});

export default function TermsPage() {
  return (
    <PolicyDocument
      title="Terms & Conditions"
      lede="These are the booking conditions supplied by Dusk & Dawn Events. This page is not a certified legal document."
    >
      <section>
        <h2>Booking confirmation</h2>
        <p>
          By booking Dusk & Dawn Events and making the agreed advance payment, the client confirms acceptance of the package,
          payment schedule, coverage, deliverables, and applicable terms.
        </p>
        <p>
          The booking is confirmed once the selected package and agreed advance payment are received. By submitting an enquiry,
          confirming a booking, or making an advance payment, the client confirms that the information provided is accurate and
          that they agree to the applicable booking terms.
        </p>
      </section>
      <section>
        <h2>Advance payment</h2>
        <p>
          The advance payment is non-refundable as the event date is reserved exclusively for the client.
        </p>
      </section>
      <section>
        <h2>Remaining balance and payment schedule</h2>
        <p>
          The remaining balance must generally be settled no later than 7 days before the event, unless otherwise agreed in
          writing.
        </p>
      </section>
      <section>
        <h2>Event coverage and agreed package</h2>
        <p>
          For a confirmed booking, the client acknowledges and agrees to the selected package, event coverage, payment
          schedule, additional-session charges, album selection and approval process, editing and revision terms, and the
          applicable conditions. Final deliverables will follow the confirmed package.
        </p>
      </section>
      <section>
        <h2>Additional services and charges</h2>
        <p>
          Any additional rituals, ceremonies, functions, extended coverage, travel, accommodation, parking, venue charges, or
          special requirements outside the confirmed package may attract additional charges.
        </p>
      </section>
      <section>
        <h2>Album selection and approval</h2>
        <p>
          Album selections, corrections, and approvals are the client’s responsibility. Album-related payments must be cleared
          before printing, and changes requested after print approval or production may incur additional charges.
        </p>
      </section>
      <section>
        <h2>Editing and revision terms</h2>
        <p>
          Standard colour correction, basic retouching, and creative editing are included where applicable.
        </p>
      </section>
      <section>
        <h2>Deliverables and RAW files</h2>
        <p>
          RAW files, project files, and unused footage are not included unless specifically agreed in writing.
        </p>
      </section>
      <section>
        <h2>Delivery timelines</h2>
        <p>
          Delivery timelines depend on the package, selections, approvals, editing requirements, and album production. Delays
          in receiving required information, selections, or approvals may affect delivery timelines.
        </p>
      </section>
      <section>
        <h2>Client responsibilities</h2>
        <p>
          The client is responsible for providing accurate event schedules, important ritual timings, names, spellings, dates,
          photo selections, and required approvals within the agreed timelines.
        </p>
      </section>
      <section>
        <h2>Changes to agreed services</h2>
        <p>
          Any special commitment, exception, or change to the agreed package should be recorded in writing and approved by both
          Dusk & Dawn Events and the client before the relevant service is provided.
        </p>
      </section>
    </PolicyDocument>
  );
}
