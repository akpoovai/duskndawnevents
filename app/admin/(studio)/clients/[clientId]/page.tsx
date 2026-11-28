"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { usePortalContext } from "../../../../components/panel/portal";

type ClientDetail = {
  client: {
    id: string;
    bookingId: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    brideName: string;
    groomName: string;
    bridePhone: string;
    groomPhone: string;
    notes: string;
    internalNotes: string;
    status: "active" | "inactive";
    archived: boolean;
  };
  events: { id: string; name: string; date: string; status: string; selectionCount: number; selectionLimit: number; selectionsLocked: boolean }[];
  activity: { id: string; type: string; createdAt: number }[];
};

type DocumentRow = { id: string; name: string; type: string; visibleToClient: boolean };

export default function ClientDetailPage() {
  const params = useParams<{ clientId: string }>();
  const { call, session } = usePortalContext();
  const [detail, setDetail] = useState<ClientDetail | null>(null);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [resetLink, setResetLink] = useState("");

  async function load() {
    const data = await call(`/api/admin/clients/${params.clientId}`);
    setDetail(data as unknown as ClientDetail);
    const docs = await call(`/api/admin/clients/${params.clientId}/documents`);
    setDocuments(docs as unknown as DocumentRow[]);
  }

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, params.clientId]);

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
          address: form.get("address"),
          brideName: form.get("brideName"),
          groomName: form.get("groomName"),
          bridePhone: form.get("bridePhone"),
          groomPhone: form.get("groomPhone"),
          notes: form.get("notes"),
          internalNotes: form.get("internalNotes"),
          status: form.get("status"),
        }),
      });
      setMessage("Client details saved.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the client.");
    }
  }

  async function uploadDocument(file: File) {
    const presign = await call(`/api/admin/clients/${params.clientId}/documents`, {
      method: "POST",
      body: JSON.stringify({
        name: file.name,
        type: "other",
        contentType: file.type || "application/pdf",
        size: file.size,
      }),
    });
    await fetch(String(presign.uploadUrl), { method: "PUT", body: file, headers: { "content-type": file.type || "application/pdf" } });
    await call(`/api/admin/clients/${params.clientId}/documents`, {
      method: "POST",
      body: JSON.stringify({
        action: "complete",
        documentId: presign.documentId,
        key: presign.key,
        name: file.name,
        type: "other",
        visibleToClient: true,
        notes: "",
      }),
    });
    await load();
  }

  if (error && !detail) return <p className="panel-error">{error}</p>;
  if (!detail) return <p className="panel-status">Loading client…</p>;
  const { client, events, activity } = detail;

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Client · {client.bookingId}</p>
          <h1>{client.name}</h1>
        </div>
        <button
          className="panel-button-quiet"
          onClick={() => call(`/api/admin/clients/${client.id}/archive`, { method: "POST", body: JSON.stringify({ archived: !client.archived }) }).then(() => load())}
        >
          {client.archived ? "Restore client" : "Archive client"}
        </button>
      </header>
      <form className="panel-form" onSubmit={save}>
        <label>Name<input name="name" defaultValue={client.name} required /></label>
        <label>Email<input name="email" type="email" defaultValue={client.email} required /></label>
        <label>Phone<input name="phone" defaultValue={client.phone} required /></label>
        <label>Address<input name="address" defaultValue={client.address} /></label>
        <label>Bride<input name="brideName" defaultValue={client.brideName} /></label>
        <label>Groom<input name="groomName" defaultValue={client.groomName} /></label>
        <label>Bride phone<input name="bridePhone" defaultValue={client.bridePhone} /></label>
        <label>Groom phone<input name="groomPhone" defaultValue={client.groomPhone} /></label>
        <label>Access
          <select name="status" defaultValue={client.status}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className="panel-span">Client notes<textarea name="notes" defaultValue={client.notes} /></label>
        <label className="panel-span">Internal notes (never shown to client)<textarea name="internalNotes" defaultValue={client.internalNotes} /></label>
        <button className="panel-button">Save client</button>
      </form>
      <div className="panel-form">
        <button
          type="button"
          className="panel-button-quiet"
          onClick={async () => {
            const result = await call(`/api/admin/clients/${client.id}/reset-password`, { method: "POST" });
            setResetLink(String(result.resetLink ?? ""));
            setMessage("Password reset link generated.");
          }}
        >
          Generate password reset link
        </button>
        {resetLink && (
          <p className="panel-section">
            <a href={resetLink}>Open reset link</a> (send this to the client securely)
          </p>
        )}
      </div>
      <section className="panel-section">
        <p className="panel-kicker">Documents</p>
        <label className="panel-button">
          Upload document
          <input
            className="visually-hidden"
            type="file"
            accept=".pdf,image/*"
            onChange={(e) => e.target.files?.[0] && uploadDocument(e.target.files[0]).catch((reason) => setError(reason.message))}
          />
        </label>
        <div className="panel-list">
          {documents.map((doc) => (
            <article key={doc.id}>
              <strong>{doc.name}</strong> · {doc.type} {doc.visibleToClient ? "· visible to client" : ""}
            </article>
          ))}
        </div>
      </section>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      <h2>Events</h2>
      <div className="panel-list">
        {events.map((event) => (
          <article className="panel-section" key={event.id}>
            <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
            <span>{event.date} · {event.selectionCount}/{event.selectionLimit} · {event.selectionsLocked ? "Locked" : "Open"}</span>
          </article>
        ))}
      </div>
      <h2>Activity</h2>
      <div className="panel-list">
        {activity.map((row) => (
          <article key={row.id}>
            <strong>{row.type.replaceAll("_", " ")}</strong>
            <span>{new Date(row.createdAt).toLocaleString()}</span>
          </article>
        ))}
      </div>
    </>
  );
}