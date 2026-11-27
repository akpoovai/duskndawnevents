"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type EventRow = { id: string; name: string; clientName: string; date: string; status: string; type: string };
type ClientRow = { id: string; name: string };

const empty = { name: "", type: "Wedding", date: "", startTime: "", location: "", contactPhone: "", notes: "", status: "pending", clientId: "", totalAmount: 0, advancePayment: 0, selectionLimit: 50, selectionDeadline: "", team: [] as { role: string; name: string }[] };

export default function EventsPage() {
  const { call, session } = usePortalContext();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  async function load(search = query) {
    const [eventData, clientData] = await Promise.all([
      call(`/api/admin/events?q=${encodeURIComponent(search)}`),
      call("/api/admin/clients"),
    ]);
    setEvents(eventData as unknown as EventRow[]);
    setClients(clientData as unknown as ClientRow[]);
  }

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const teamRole = String(form.get("teamRole") ?? "");
    const teamName = String(form.get("teamName") ?? "");
    try {
      await call("/api/admin/events", {
        method: "POST",
        body: JSON.stringify({
          ...empty,
          name: form.get("name"),
          type: form.get("type"),
          date: form.get("date"),
          startTime: String(form.get("startTime") ?? "").slice(0, 5),
          location: form.get("location"),
          contactPhone: form.get("contactPhone"),
          notes: form.get("notes"),
          status: form.get("status"),
          clientId: form.get("clientId"),
          totalAmount: Number(form.get("totalAmount") || 0),
          advancePayment: Number(form.get("advancePayment") || 0),
          selectionLimit: Number(form.get("selectionLimit") || 50),
          selectionDeadline: form.get("selectionDeadline") || "",
          team: teamName ? [{ role: teamRole, name: teamName }] : [],
        }),
      });
      event.currentTarget.reset();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the event.");
    }
  }

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Events</p>
          <h1>Bookings and galleries</h1>
        </div>
      </header>
      <form className="panel-form" onSubmit={(event) => { event.preventDefault(); const search = String(new FormData(event.currentTarget).get("q") ?? ""); setQuery(search); load(search).catch((reason) => setError(reason.message)); }}>
        <label className="panel-span">Search<input name="q" placeholder="Name, client, location, or status" /></label>
        <button className="panel-button">Search</button>
      </form>
      <form className="panel-form" onSubmit={create}>
        <label>Event name<input name="name" required /></label>
        <label>Type<input name="type" defaultValue="Wedding" required /></label>
        <label>Client
          <select name="clientId" required defaultValue="">
            <option value="" disabled>Choose a client</option>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
        </label>
        <label>Date<input name="date" type="date" required /></label>
        <label>Start time<input name="startTime" type="time" /></label>
        <label>Location<input name="location" /></label>
        <label>Contact phone<input name="contactPhone" /></label>
        <label>Status
          <select name="status" defaultValue="pending">
            <option>pending</option><option>confirmed</option><option>completed</option><option>cancelled</option>
          </select>
        </label>
        <label>Total amount<input name="totalAmount" type="number" min="0" step="0.01" defaultValue="0" /></label>
        <label>Advance<input name="advancePayment" type="number" min="0" step="0.01" defaultValue="0" /></label>
        <label>Selection limit<input name="selectionLimit" type="number" min="1" defaultValue="50" /></label>
        <label>Selection deadline<input name="selectionDeadline" type="date" /></label>
        <label>Team role
          <select name="teamRole" defaultValue="photographer">
            <option value="photographer">Photographer</option>
            <option value="videographer">Videographer</option>
            <option value="drone">Drone operator</option>
            <option value="assistant">Assistant</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>Team member<input name="teamName" /></label>
        <label className="panel-span">Notes<textarea name="notes" /></label>
        <button className="panel-button">Create event</button>
      </form>
      {error && <p className="panel-error">{error}</p>}
      <div className="panel-list">
        {events.length === 0 && <p className="panel-status">No events yet.</p>}
        {events.map((event) => (
          <article className="panel-section" key={event.id}>
            <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
            <span>{event.date} · {event.clientName} · <i className={`tag tag-${event.status}`}>{event.status}</i></span>
          </article>
        ))}
      </div>
    </>
  );
}
