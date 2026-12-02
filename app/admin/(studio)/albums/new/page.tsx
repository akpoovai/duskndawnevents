"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../../../components/panel/portal";

type ClientRow = { id: string; name: string };
type EventRow = { id: string; name: string; clientId: string };

export default function NewAlbumPage() {
  const { call, session } = usePortalContext();
  const router = useRouter();
  const searchParams = useSearchParams();
  const presetClientId = searchParams.get("clientId") ?? "";
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [clientId, setClientId] = useState(presetClientId);
  const [eventId, setEventId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (presetClientId) setClientId(presetClientId);
  }, [presetClientId]);

  useEffect(() => {
    if (!session) return;
    Promise.all([call("/api/admin/clients"), call("/api/admin/events")])
      .then(([clientData, eventData]) => {
        setClients(clientData as unknown as ClientRow[]);
        setEvents(eventData as unknown as EventRow[]);
      })
      .catch((reason) => setError(reason.message));
  }, [session, call]);

  const clientEvents = events.filter((event) => event.clientId === clientId);

  return (
    <div className="studio-legacy">
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Albums</p>
          <h1>Create album</h1>
        </div>
        <Link className="panel-button-quiet" href="/admin/albums">
          Back
        </Link>
      </header>
      {error && <p className="panel-error">{error}</p>}
      <form
        className="panel-form"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          setBusy(true);
          call("/api/admin/albums", {
            method: "POST",
            body: JSON.stringify({
              clientId,
              eventId,
              title: data.get("title"),
              internalDescription: data.get("internalDescription"),
            }),
          })
            .then((result) => {
              router.push(`/admin/albums/${String((result as { id: string }).id)}`);
            })
            .catch((reason) => setError(reason.message))
            .finally(() => setBusy(false));
        }}
      >
        <label>
          Client
          <select required value={clientId} onChange={(e) => {
            setClientId(e.target.value);
            setEventId("");
          }}>
            <option value="">Select client</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Event
          <select required value={eventId} onChange={(e) => setEventId(e.target.value)} disabled={!clientId}>
            <option value="">Select event</option>
            {clientEvents.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Album title
          <input name="title" required maxLength={180} />
        </label>
        <label className="panel-span">
          Internal description (optional)
          <textarea name="internalDescription" rows={4} />
        </label>
        <button className="panel-button" type="submit" disabled={busy}>
          Create album
        </button>
      </form>
    </div>
  );
}