"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { EventBreadcrumbs } from "../../../../../components/panel/event-breadcrumbs";
import { usePortalContext } from "../../../../../components/panel/portal";
import { EVENT_STATUS_OPTIONS, EVENT_TYPES, PAYMENT_METHOD_OPTIONS } from "../../../../../lib/panel-constants";

type StudioEvent = {
  id: string;
  clientId: string;
  clientName: string;
  name: string;
  type: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  location: string;
  contactPhone: string;
  notes: string;
  internalNotes: string;
  status: string;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: string;
  pendingBalance: number;
  selectionLimit: number;
  selectionEnabled: boolean;
  downloadsEnabled: boolean;
  allowGalleryZip: boolean;
  allowVideoDownloads: boolean;
  watermarkEnabled: boolean;
  downloadLimit: number;
  downloadCount: number;
  selectionsLocked: boolean;
  selectionCount: number;
  selectionDeadline: string;
  galleryExpiryDate: string;
  updatedAt: number;
  archived: boolean;
};

type PaymentRow = { id: string; amount: number; method: string; reference: string; paidAt: number };

export default function EventSettingsPage() {
  const params = useParams<{ eventId: string }>();
  const router = useRouter();
  const { call, session, user } = usePortalContext();
  const [event, setEvent] = useState<StudioEvent | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    const detail = await call(`/api/admin/events/${params.eventId}`);
    setEvent(detail.event as StudioEvent);
    setPayments((detail.payments as PaymentRow[]) ?? []);
    const clientData = await call("/api/admin/clients");
    setClients(clientData as unknown as { id: string; name: string }[]);
  }, [call, params.eventId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  async function save(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!event) return;
    const form = new FormData(formEvent.currentTarget);
    try {
      await call(`/api/admin/events/${event.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientId: form.get("clientId"),
          name: form.get("name"),
          type: form.get("type"),
          date: form.get("date"),
          startTime: String(form.get("startTime") ?? "").slice(0, 5),
          endTime: String(form.get("endTime") ?? "").slice(0, 5),
          venue: form.get("venue"),
          location: form.get("location"),
          contactPhone: form.get("contactPhone"),
          notes: form.get("notes"),
          internalNotes: form.get("internalNotes"),
          status: form.get("status"),
          totalAmount: Number(form.get("totalAmount")),
          selectionLimit: Number(form.get("selectionLimit")),
          selectionDeadline: form.get("selectionDeadline") || "",
          galleryExpiryDate: form.get("galleryExpiryDate") || "",
          selectionEnabled: form.get("selectionEnabled") === "on",
          downloadsEnabled: form.get("downloadsEnabled") === "on",
          allowGalleryZip: form.get("allowGalleryZip") === "on",
          allowVideoDownloads: form.get("allowVideoDownloads") === "on",
          watermarkEnabled: form.get("watermarkEnabled") === "on",
          downloadLimit: Number(form.get("downloadLimit") || 0),
          selectionsLocked: event.selectionsLocked,
        }),
      });
      setMessage("Settings saved.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save settings.");
    }
  }

  async function addPayment(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const form = new FormData(formEvent.currentTarget);
    await call(`/api/admin/events/${params.eventId}/payments`, {
      method: "POST",
      body: JSON.stringify({
        amount: Number(form.get("amount")),
        method: form.get("method"),
        reference: form.get("reference"),
        notes: form.get("notes"),
      }),
    });
    formEvent.currentTarget.reset();
    setMessage("Payment recorded.");
    await load();
  }

  if (!event) return <p className={error ? "panel-error studio-legacy" : "panel-status studio-legacy"}>{error || "Loading…"}</p>;

  return (
    <div className="studio-legacy">
      <EventBreadcrumbs clientName={event.clientName} eventName={event.name} eventId={event.id} />
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Advanced settings</p>
          <h1>{event.name}</h1>
        </div>
        <Link className="panel-button-quiet" href={`/admin/events/${event.id}`}>Back to folders</Link>
      </header>
      <form className="panel-form" key={event.updatedAt} onSubmit={save}>
        <label>Event name<input name="name" defaultValue={event.name} required /></label>
        <label>Type
          <select name="type" defaultValue={event.type}>
            {EVENT_TYPES.map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label>Client
          <select name="clientId" defaultValue={event.clientId}>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
        </label>
        <label>Date<input name="date" type="date" defaultValue={event.date} required /></label>
        <label>Start<input name="startTime" type="time" defaultValue={event.startTime} /></label>
        <label>End<input name="endTime" type="time" defaultValue={event.endTime} /></label>
        <label>Venue<input name="venue" defaultValue={event.venue} /></label>
        <label>Location<input name="location" defaultValue={event.location} /></label>
        <label>Phone<input name="contactPhone" defaultValue={event.contactPhone} /></label>
        <label>Status
          <select name="status" defaultValue={event.status}>
            {EVENT_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label>Package total<input name="totalAmount" type="number" min="0" step="0.01" defaultValue={event.totalAmount} /></label>
        <p className="panel-status">Paid ₹{event.amountPaid.toFixed(2)} · Balance ₹{event.pendingBalance.toFixed(2)}</p>
        <label>Selection limit<input name="selectionLimit" type="number" min="1" defaultValue={event.selectionLimit} /></label>
        <label>Selection deadline<input name="selectionDeadline" type="date" defaultValue={event.selectionDeadline} /></label>
        <label>Gallery expiry<input name="galleryExpiryDate" type="date" defaultValue={event.galleryExpiryDate} /></label>
        <label>Download limit<input name="downloadLimit" type="number" min="0" defaultValue={event.downloadLimit} /></label>
        <label><input name="selectionEnabled" type="checkbox" defaultChecked={event.selectionEnabled} /> Selection open</label>
        <label><input name="downloadsEnabled" type="checkbox" defaultChecked={event.downloadsEnabled} /> Downloads enabled</label>
        <label><input name="allowGalleryZip" type="checkbox" defaultChecked={event.allowGalleryZip} /> Gallery manifest download</label>
        <label><input name="allowVideoDownloads" type="checkbox" defaultChecked={event.allowVideoDownloads} /> Video downloads</label>
        <label><input name="watermarkEnabled" type="checkbox" defaultChecked={event.watermarkEnabled} /> Watermark flag</label>
        <label className="panel-span">Client notes<textarea name="notes" defaultValue={event.notes} /></label>
        <label className="panel-span">Internal notes<textarea name="internalNotes" defaultValue={event.internalNotes} /></label>
        <button className="panel-button">Save settings</button>
      </form>
      <section className="panel-section">
        <p className="panel-kicker">Selections</p>
        <p>{event.selectionCount} / {event.selectionLimit} selected</p>
        {event.selectionsLocked && (
          <button className="panel-button-quiet" type="button" onClick={() => call(`/api/admin/events/${event.id}`, { method: "POST" }).then(() => load())}>
            Unlock selection
          </button>
        )}
      </section>
      <section className="panel-section">
        <p className="panel-kicker">Payments</p>
        <form className="panel-form" onSubmit={addPayment}>
          <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Method
            <select name="method" defaultValue="upi">
              {PAYMENT_METHOD_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          <label>Reference<input name="reference" /></label>
          <button className="panel-button">Record payment</button>
        </form>
        <div className="panel-list">
          {payments.map((payment) => (
            <article key={payment.id}>
              <strong>₹{payment.amount.toFixed(2)}</strong> · {payment.method}
              <button
                type="button"
                className="panel-button-quiet"
                onClick={async () => {
                  if (!user) return;
                  const token = await user.getIdToken();
                  const res = await fetch(`/api/admin/events/${event.id}/payments/${payment.id}/receipt`, {
                    headers: { authorization: `Bearer ${token}` },
                  });
                  const html = await res.text();
                  window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank");
                }}
              >
                Receipt
              </button>
            </article>
          ))}
        </div>
      </section>
      <div className="panel-form">
        <button type="button" className="panel-button-quiet" onClick={() => call(`/api/admin/events/${event.id}/archive`, { method: "POST", body: JSON.stringify({ archived: !event.archived }) }).then(() => load())}>
          {event.archived ? "Restore event" : "Archive event"}
        </button>
        {session?.role === "owner" ? (
          <button type="button" className="panel-button-quiet" onClick={() => setConfirmDelete(true)}>Delete event</button>
        ) : null}
      </div>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {session?.role === "owner" && confirmDelete && (
        <div className="dialog">
          <div className="panel-card">
            <h2>Delete this event?</h2>
            <button
              className="panel-button"
              onClick={() => {
                void call(`/api/admin/events/${event.id}`, { method: "DELETE" })
                  .then(() => router.push("/admin/events"))
                  .catch((reason: unknown) => {
                    setConfirmDelete(false);
                    setError(reason instanceof Error ? reason.message : "The event could not be deleted.");
                  });
              }}
            >
              Delete
            </button>
            <button className="panel-button-quiet" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}