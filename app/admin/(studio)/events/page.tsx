"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { usePortalContext } from "../../../components/panel/portal";
import { displayedClientPhone } from "../../../lib/studio/view-state";

type EventRow = { id: string; name: string; clientName: string; date: string; status: string; location: string };
type ClientRow = { id: string; name: string; phone: string };

export default function EventsPage() {
  const { call, session } = usePortalContext();
  const router = useRouter();
  const searchParams = useSearchParams();
  const presetClientId = searchParams.get("clientId") ?? "";
  const [events, setEvents] = useState<EventRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [selectedClientId, setSelectedClientId] = useState(presetClientId);
  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const selectedClient = clients.find((client) => client.id === selectedClientId);
  const clientPhone = displayedClientPhone(phoneOverride, selectedClient?.phone);

  async function load(search = query) {
    const [eventData, clientData] = await Promise.all([
      call(`/api/admin/events?q=${encodeURIComponent(search)}`),
      call("/api/admin/clients"),
    ]);
    setEvents(eventData as unknown as EventRow[]);
    setClients(clientData as unknown as ClientRow[]);
  }

  useEffect(() => {
    if (presetClientId) setSelectedClientId(presetClientId);
  }, [presetClientId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session]);

  async function create(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const form = new FormData(formEvent.currentTarget);
    setPending(true);
    setError("");
    try {
      const created = await call("/api/admin/events", {
        method: "POST",
        body: JSON.stringify({
          clientId: form.get("clientId"),
          name: form.get("name"),
          type: "Wedding",
          date: form.get("date"),
          location: form.get("location") || "",
          contactPhone: form.get("contactPhone") || clientPhone,
          status: "enquiry",
        }),
      });
      const eventId = String((created as { id?: string }).id ?? "");
      if (!eventId) throw new Error("Event was created but no ID was returned.");
      router.push(`/admin/events/${eventId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the event.");
      setPending(false);
    }
  }

  return (
    <div className="studio-legacy">
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Events</p>
          <h1>Bookings and galleries</h1>
        </div>
      </header>
      <form
        className="panel-form"
        onSubmit={(event) => {
          event.preventDefault();
          const search = String(new FormData(event.currentTarget).get("q") ?? "");
          setQuery(search);
          load(search).catch((reason) => setError(reason.message));
        }}
      >
        <label className="panel-span">Search<input name="q" placeholder="Name, client, location, or status" /></label>
        <button className="panel-button">Search</button>
      </form>
      <section className="panel-section">
        <p className="panel-kicker">New event</p>
        <form className="panel-form" onSubmit={create}>
          <label>Client
            <select
              name="clientId"
              required
              value={selectedClientId}
              onChange={(event) => {
                setPhoneOverride(null);
                setSelectedClientId(event.target.value);
              }}
            >
              <option value="" disabled>Select client</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>{client.name}</option>
              ))}
            </select>
          </label>
          <label>Client phone
            <input name="contactPhone" value={clientPhone} readOnly={Boolean(selectedClient?.phone)} onChange={(e) => setPhoneOverride(e.target.value)} />
          </label>
          <label>Event name<input name="name" required placeholder="Poovai — Wedding" /></label>
          <label>Event date<input name="date" type="date" required /></label>
          <label>Location<input name="location" placeholder="Optional" /></label>
          <button className="panel-button" disabled={pending}>{pending ? "Creating…" : "Create event"}</button>
        </form>
      </section>
      {error && <p className="panel-error">{error}</p>}
      <div className="panel-list">
        {events.length === 0 && <p className="panel-status">No events yet.</p>}
        {events.map((event) => (
          <article className="panel-section" key={event.id}>
            <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
            <span>{event.date} · {event.clientName}{event.location ? ` · ${event.location}` : ""}</span>
          </article>
        ))}
      </div>
    </div>
  );
}