"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ENQUIRY_STATUS_LABELS, ENQUIRY_STATUS_OPTIONS } from "../../../../lib/panel-constants";
import { usePortalContext } from "../../../../components/panel/portal";

type EnquiryDetail = {
  id: string;
  name: string;
  email: string;
  phone: string;
  eventType: string;
  eventDate: string;
  venue: string;
  location: string;
  servicesInterestedIn: string;
  sourceService: string;
  message: string;
  status: string;
  internalNotes: string;
  followUpNotes: string;
  createdAt: number;
  convertedClientId: string | null;
  convertedEventId: string | null;
};

export default function EnquiryDetailPage() {
  const params = useParams<{ enquiryId: string }>();
  const router = useRouter();
  const { call, session } = usePortalContext();
  const [enquiry, setEnquiry] = useState<EnquiryDetail | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [credentials, setCredentials] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [followUpNotes, setFollowUpNotes] = useState("");

  const load = useCallback(async () => {
    const data = await call(`/api/admin/enquiries/${params.enquiryId}`);
    const row = data as unknown as EnquiryDetail;
    setEnquiry(row);
    setStatus(row.status);
    setInternalNotes(row.internalNotes);
    setFollowUpNotes(row.followUpNotes);
  }, [call, params.enquiryId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  if (!enquiry) return <p className={error ? "panel-error" : "panel-status"}>{error || "Loading enquiry…"}</p>;

  return (
    <>
      <nav className="panel-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/admin">Admin</Link>
        <span>/</span>
        <Link href="/admin/enquiries">Enquiries</Link>
        <span>/</span>
        <span aria-current="page">{enquiry.name}</span>
      </nav>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">{ENQUIRY_STATUS_LABELS[enquiry.status] ?? enquiry.status}</p>
          <h1>{enquiry.name}</h1>
        </div>
        <div className="folder-icon-bar">
          <a className="photo-icon" href={`tel:${enquiry.phone}`} title="Call customer" aria-label="Call customer">
            ☎
          </a>
          <a className="photo-icon" href={`mailto:${enquiry.email}`} title="Email customer" aria-label="Email customer">
            ✉
          </a>
          <button
            type="button"
            className="photo-icon"
            title="Copy phone"
            onClick={() => navigator.clipboard.writeText(enquiry.phone).then(() => setMessage("Phone copied."))}
          >
            #
          </button>
          <button
            type="button"
            className="photo-icon"
            title="Copy email"
            onClick={() => navigator.clipboard.writeText(enquiry.email).then(() => setMessage("Email copied."))}
          >
            @
          </button>
        </div>
      </header>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {credentials && (
        <section className="panel-section">
          <p className="panel-kicker">Client credentials (copy now)</p>
          <pre>{credentials}</pre>
        </section>
      )}
      <section className="panel-section">
        <dl className="event-summary-grid">
          <div>
            <dt>Phone</dt>
            <dd>{enquiry.phone}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{enquiry.email}</dd>
          </div>
          <div>
            <dt>Event type</dt>
            <dd>{enquiry.eventType}</dd>
          </div>
          <div>
            <dt>Preferred date</dt>
            <dd>{enquiry.eventDate || "—"}</dd>
          </div>
          <div>
            <dt>Venue / location</dt>
            <dd>{enquiry.venue || enquiry.location || "—"}</dd>
          </div>
          <div>
            <dt>Services</dt>
            <dd>{enquiry.servicesInterestedIn}</dd>
          </div>
          {enquiry.sourceService ? (
            <div>
              <dt>Enquired via</dt>
              <dd>{enquiry.sourceService}</dd>
            </div>
          ) : null}
          <div>
            <dt>Received</dt>
            <dd>{new Date(enquiry.createdAt).toLocaleString()}</dd>
          </div>
        </dl>
        {enquiry.message ? (
          <>
            <p className="panel-kicker">Message</p>
            <p>{enquiry.message}</p>
          </>
        ) : null}
      </section>
      <section className="panel-section">
        <label>
          Status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {ENQUIRY_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="panel-span">
          Internal notes
          <textarea value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} rows={4} />
        </label>
        <label className="panel-span">
          Follow-up notes
          <textarea value={followUpNotes} onChange={(e) => setFollowUpNotes(e.target.value)} rows={3} />
        </label>
        <button
          className="panel-button"
          type="button"
          onClick={() =>
            call(`/api/admin/enquiries/${enquiry.id}`, {
              method: "PATCH",
              body: JSON.stringify({ status, internalNotes, followUpNotes }),
            })
              .then(() => {
                setMessage("Enquiry updated.");
                return load();
              })
              .catch((reason) => setError(reason.message))
          }
        >
          Save notes &amp; status
        </button>
      </section>
      <section className="panel-section">
        <p className="panel-kicker">Create client gallery</p>
        <p>Converts this enquiry into a client and opens Create Client Gallery with their gallery ready.</p>
        <button
          className="panel-button"
          type="button"
          onClick={() =>
            call(`/api/admin/enquiries/${enquiry.id}`, { method: "POST" })
              .then((result) => {
                const clientId = String(result.clientId);
                const eventId = String(result.eventId);
                if (result.temporaryPassword) {
                  setCredentials(`Email: ${enquiry.email}\nPassword: ${String(result.temporaryPassword)}`);
                }
                setMessage(result.alreadyConverted ? "Already converted — opening gallery workflow." : "Converted to client.");
                router.push(`/admin/create-gallery?clientId=${encodeURIComponent(clientId)}&eventId=${encodeURIComponent(eventId)}`);
              })
              .catch((reason) => setError(reason.message))
          }
        >
          Convert &amp; open Create Client Gallery
        </button>
        {enquiry.convertedClientId && enquiry.convertedEventId ? (
          <Link
            className="panel-button-quiet"
            href={`/admin/create-gallery?clientId=${enquiry.convertedClientId}&eventId=${enquiry.convertedEventId}`}
          >
            Open existing gallery
          </Link>
        ) : null}
      </section>
    </>
  );
}