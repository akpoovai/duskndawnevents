"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  ALBUM_PRODUCTION_STATUS_LABELS,
  ALBUM_REVIEW_STATUS_LABELS,
  CLIENT_RELATIONSHIP_LABELS,
  ENQUIRY_STATUS_LABELS,
  EVENT_STATUS_LABELS,
} from "../../../../lib/panel-constants";
import { usePortalContext } from "../../../../components/panel/portal";

type Tab = "overview" | "events" | "galleries" | "albums" | "enquiries" | "packages" | "notes" | "activity";

type Hub = {
  client: {
    id: string;
    bookingId: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    relationshipStatus: string;
    internalNotes: string;
    createdAt: number;
    updatedAt: number;
  };
  summary: {
    totalEvents: number;
    totalGalleries: number;
    totalAlbums: number;
    upcomingEvents: number;
    pendingAlbumApprovals: number;
    lastActivityAt: number;
  };
  events: { id: string; name: string; type: string; date: string; venue: string; status: string; albumStatus: string | null }[];
  galleries: {
    eventId: string;
    eventName: string;
    eventDate: string;
    photoCount: number;
    selectionStatus: string;
    selectionsLocked: boolean;
    downloadsEnabled: boolean;
  }[];
  albums: {
    id: string;
    title: string;
    eventName: string;
    pageCount: number;
    reviewStatus: string;
    productionStatus: string;
    approvalProgress: { approved: number; total: number };
    finalApprovedAt: number | null;
    updatedAt: number;
  }[];
  enquiries: { id: string; createdAt: number; eventType: string; eventDate: string; servicesInterestedIn: string; status: string; message: string }[];
  packages: { eventId: string; eventName: string; eventDate: string; packageName: string; services: string; bookingDate: number }[];
  timeline: { id: string; title: string; href?: string; createdAt: number }[];
};

type StaffNote = { id: string; text: string; authorName: string; createdAt: number; updatedAt: number };

export default function ClientHubPage() {
  const clientId = String(useParams().clientId ?? "");
  const { call, session } = usePortalContext();
  const [hub, setHub] = useState<Hub | null>(null);
  const [notes, setNotes] = useState<StaffNote[]>([]);
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [documents, setDocuments] = useState<{ id: string; name: string }[]>([]);

  const load = useCallback(async () => {
    const data = await call(`/api/admin/clients/${clientId}/hub`);
    setHub(data as unknown as Hub);
    const [noteRows, docs] = await Promise.all([
      call(`/api/admin/clients/${clientId}/notes`),
      call(`/api/admin/clients/${clientId}/documents`),
    ]);
    setNotes(noteRows as unknown as StaffNote[]);
    setDocuments(docs as unknown as { id: string; name: string }[]);
  }, [call, clientId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  async function saveOverview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await call(`/api/admin/clients/${clientId}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: form.get("name"),
        email: form.get("email"),
        phone: form.get("phone"),
        address: form.get("address"),
        relationshipStatus: form.get("relationshipStatus"),
        internalNotes: form.get("internalNotes"),
      }),
    });
    setMessage("Client saved.");
    await load();
  }

  async function addNote(text: string) {
    await call(`/api/admin/clients/${clientId}/notes`, { method: "POST", body: JSON.stringify({ text }) });
    await load();
  }

  function copy(value: string) {
    void navigator.clipboard.writeText(value).then(() => setMessage("Copied."));
  }

  const phoneDigits = hub?.client.phone.replace(/\D/g, "") ?? "";

  if (!hub) return <p className="panel-status studio-legacy">Loading client…</p>;

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "events", label: "Events" },
    { id: "galleries", label: "Galleries" },
    { id: "albums", label: "Albums" },
    { id: "enquiries", label: "Enquiries" },
    { id: "packages", label: "Packages" },
    { id: "notes", label: "Notes" },
    { id: "activity", label: "Activity" },
  ];

  return (
    <div className="studio-legacy">
      <header className="panel-head panel-head--split">
        <div>
          <p className="panel-kicker">Client · {hub.client.bookingId}</p>
          <h1>{hub.client.name}</h1>
          <p>{CLIENT_RELATIONSHIP_LABELS[hub.client.relationshipStatus] ?? hub.client.relationshipStatus}</p>
        </div>
        <Link className="panel-button-quiet" href="/admin/clients">
          All clients
        </Link>
      </header>

      <section className="panel-metrics album-metrics">
        <article>
          <p className="panel-kicker">Events</p>
          <p>{hub.summary.totalEvents}</p>
        </article>
        <article>
          <p className="panel-kicker">Galleries</p>
          <p>{hub.summary.totalGalleries}</p>
        </article>
        <article>
          <p className="panel-kicker">Albums</p>
          <p>{hub.summary.totalAlbums}</p>
        </article>
        <article>
          <p className="panel-kicker">Upcoming</p>
          <p>{hub.summary.upcomingEvents}</p>
        </article>
        <article>
          <p className="panel-kicker">Pending approvals</p>
          <p>{hub.summary.pendingAlbumApprovals}</p>
        </article>
      </section>

      <div className="client-quick-actions panel-actions">
        {phoneDigits && (
          <>
            <a className="panel-button-quiet" href={`tel:${hub.client.phone}`}>
              Call
            </a>
            <a className="panel-button-quiet" href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
            <button type="button" className="panel-button-quiet" onClick={() => copy(hub.client.phone)}>
              Copy phone
            </button>
          </>
        )}
        <a className="panel-button-quiet" href={`mailto:${hub.client.email}`}>
          Email
        </a>
        <button type="button" className="panel-button-quiet" onClick={() => copy(hub.client.email)}>
          Copy email
        </button>
        <Link className="panel-button-quiet" href={`/admin/events?clientId=${clientId}`}>
          Create event
        </Link>
        <Link className="panel-button-quiet" href={`/admin/create-gallery?clientId=${clientId}`}>
          Create gallery
        </Link>
        <Link className="panel-button-quiet" href={`/admin/albums/new?clientId=${clientId}`}>
          Create album
        </Link>
      </div>

      <nav className="client-hub-tabs">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "is-active" : ""}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}

      {tab === "overview" && (
        <form className="panel-form" onSubmit={saveOverview}>
          <label>
            Name
            <input name="name" defaultValue={hub.client.name} required />
          </label>
          <label>
            Email
            <input name="email" type="email" defaultValue={hub.client.email} required />
          </label>
          <label>
            Phone
            <input name="phone" defaultValue={hub.client.phone} required />
          </label>
          <label>
            Address
            <input name="address" defaultValue={hub.client.address} />
          </label>
          <label>
            Client status
            <select name="relationshipStatus" defaultValue={hub.client.relationshipStatus}>
              {Object.entries(CLIENT_RELATIONSHIP_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="panel-span">
            Legacy internal notes field
            <textarea name="internalNotes" defaultValue={hub.client.internalNotes} rows={3} />
          </label>
          <p className="panel-kicker">
            Created {new Date(hub.client.createdAt).toLocaleString()} · Last activity{" "}
            {new Date(hub.summary.lastActivityAt).toLocaleString()}
          </p>
          <button className="panel-button">Save overview</button>
        </form>
      )}

      {tab === "overview" && documents.length > 0 && (
        <section className="panel-section">
          <p className="panel-kicker">Client documents</p>
          <ul className="panel-list">
            {documents.map((doc) => (
              <li key={doc.id}>{doc.name}</li>
            ))}
          </ul>
        </section>
      )}

      {tab === "events" && (
        <div className="panel-list">
          {hub.events.length === 0 && <p className="panel-status">No events yet.</p>}
          {hub.events.map((event) => (
            <article className="panel-section" key={event.id}>
              <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
              <p>
                {event.type} · {event.date} · {EVENT_STATUS_LABELS[event.status] ?? event.status}
              </p>
              <p className="panel-kicker">{event.venue || "—"}</p>
            </article>
          ))}
        </div>
      )}

      {tab === "galleries" && (
        <div className="panel-list">
          {hub.galleries.length === 0 && <p className="panel-status">No galleries yet.</p>}
          {hub.galleries.map((gallery) => (
            <article className="panel-section" key={gallery.eventId}>
              <Link href={`/admin/manage-clients/${clientId}`}>{gallery.eventName}</Link>
              <p>
                {gallery.eventDate} · {gallery.photoCount} photos · {gallery.selectionStatus}
              </p>
              <p className="panel-kicker">
                {gallery.selectionsLocked ? "Locked" : "Open"} · Downloads {gallery.downloadsEnabled ? "on" : "off"}
              </p>
            </article>
          ))}
        </div>
      )}

      {tab === "albums" && (
        <div className="panel-list">
          {hub.albums.length === 0 && <p className="panel-status">No albums yet.</p>}
          {hub.albums.map((album) => (
            <article className="panel-section" key={album.id}>
              <Link href={`/admin/albums/${album.id}`}>{album.title}</Link>
              <p>
                {album.eventName} · {album.pageCount} pages · {album.approvalProgress.approved}/{album.approvalProgress.total}{" "}
                approved
              </p>
              <p className="panel-kicker">
                {ALBUM_REVIEW_STATUS_LABELS[album.reviewStatus] ?? album.reviewStatus}
                {album.finalApprovedAt ? " · Finally approved" : ""} ·{" "}
                {ALBUM_PRODUCTION_STATUS_LABELS[album.productionStatus] ?? album.productionStatus}
              </p>
            </article>
          ))}
        </div>
      )}

      {tab === "enquiries" && (
        <div className="panel-list">
          {hub.enquiries.length === 0 && <p className="panel-status">No linked enquiries.</p>}
          {hub.enquiries.map((row) => (
            <article className="panel-section" key={row.id}>
              <Link href={`/admin/enquiries/${row.id}`}>{row.eventType || "Enquiry"}</Link>
              <p>
                {new Date(row.createdAt).toLocaleString()} · {ENQUIRY_STATUS_LABELS[row.status] ?? row.status}
              </p>
              <p className="panel-kicker">{row.servicesInterestedIn || row.message.slice(0, 120)}</p>
            </article>
          ))}
        </div>
      )}

      {tab === "packages" && (
        <div className="panel-list">
          {hub.packages.length === 0 && <p className="panel-status">No package data on file for this client.</p>}
          {hub.packages.map((row) => (
            <article className="panel-section" key={row.eventId}>
              <p>
                <strong>{row.packageName}</strong> · {row.eventName}
              </p>
              <p>
                {row.eventDate} · Booked {new Date(row.bookingDate).toLocaleDateString()}
              </p>
              <p className="panel-kicker">{row.services || "No services recorded"}</p>
            </article>
          ))}
        </div>
      )}

      {tab === "notes" && (
        <section>
          <NoteComposer onAdd={(text) => addNote(text).catch((reason) => setError(reason.message))} />
          <div className="panel-list">
            {notes.length === 0 && <p className="panel-status">No staff notes yet.</p>}
            {notes.map((note) => (
              <article className="panel-section" key={note.id}>
                <p>{note.text}</p>
                <p className="panel-kicker">
                  {note.authorName} · {new Date(note.createdAt).toLocaleString()}
                </p>
                <button
                  type="button"
                  className="panel-button-quiet"
                  onClick={() =>
                    call(`/api/admin/clients/${clientId}/notes/${note.id}`, { method: "DELETE" }).then(() => load())
                  }
                >
                  Delete
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === "activity" && (
        <div className="panel-list client-timeline">
          {hub.timeline.length === 0 && <p className="panel-status">No recorded activity yet.</p>}
          {hub.timeline.map((row) => (
            <article className="panel-section" key={row.id}>
              {row.href ? <Link href={row.href}>{row.title}</Link> : <strong>{row.title}</strong>}
              <p className="panel-kicker">{new Date(row.createdAt).toLocaleString()}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function NoteComposer({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="panel-form panel-section"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        onAdd(text.trim());
        setText("");
      }}
    >
      <label className="panel-span">
        New internal note
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} />
      </label>
      <button className="panel-button" type="submit">
        Add note
      </button>
    </form>
  );
}