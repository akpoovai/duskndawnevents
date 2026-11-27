"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { usePortalContext } from "../../../../components/panel/portal";

type ClientDetail = {
  client: { id: string; name: string; email: string; phone: string; notes: string; status: "active" | "inactive" };
  events: { id: string; name: string; date: string; status: string; selectionCount: number; selectionLimit: number; selectionsLocked: boolean }[];
};

export default function ClientDetailPage() {
  const params = useParams<{ clientId: string }>();
  const { call, session } = usePortalContext();
  const [detail, setDetail] = useState<ClientDetail | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!session) return;
    call(`/api/admin/clients/${params.clientId}`).then((data) => setDetail(data as unknown as ClientDetail)).catch((reason) => setError(reason.message));
  }, [session, params.clientId, call]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    try {
      await call(`/api/admin/clients/${params.clientId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone"),
          notes: form.get("notes"),
          status: form.get("status"),
        }),
      });
      setMessage("Client details saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the client.");
    }
  }

  if (error && !detail) return <p className="panel-error">{error}</p>;
  if (!detail) return <p className="panel-status">Loading client…</p>;
  const { client, events } = detail;

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Client</p>
          <h1>{client.name}</h1>
        </div>
      </header>
      <form className="panel-form" onSubmit={save}>
        <label>Name<input name="name" defaultValue={client.name} required /></label>
        <label>Email<input name="email" type="email" defaultValue={client.email} required /></label>
        <label>Phone<input name="phone" defaultValue={client.phone} /></label>
        <label>Access
          <select name="status" defaultValue={client.status}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className="panel-span">Notes<textarea name="notes" defaultValue={client.notes} /></label>
        <button className="panel-button">Save client</button>
      </form>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      <h2>Events and selections</h2>
      <div className="panel-list">
        {events.length === 0 && <p className="panel-status">No events for this client yet.</p>}
        {events.map((event) => (
          <article className="panel-section" key={event.id}>
            <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
            <span>{event.date} · {event.selectionCount}/{event.selectionLimit} selected · {event.selectionsLocked ? "Locked" : "Open"}</span>
          </article>
        ))}
      </div>
    </>
  );
}
