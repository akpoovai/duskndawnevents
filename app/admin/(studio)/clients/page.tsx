"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type ClientRow = { id: string; name: string; email: string; phone: string; bookingId: string; status: string };

export default function ClientsPage() {
  const { call, session } = usePortalContext();
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);

  async function load(search = query) {
    const data = await call(`/api/admin/clients?q=${encodeURIComponent(search)}`);
    setClients(data as unknown as ClientRow[]);
  }

  useEffect(() => {
    if (!session) return;
    load("").catch((reason) => setError(reason.message));
  }, [session]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setCredentials(null);
    try {
      const result = await call("/api/admin/clients", {
        method: "POST",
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
        }),
      });
      const client = result.client as { email: string };
      setCredentials({ email: client.email, password: String(result.temporaryPassword ?? "") });
      setMessage("Client created. Copy these credentials now — the password will not be shown again.");
      event.currentTarget.reset();
      await load("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the client.");
    }
  }

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Clients</p>
          <h1>People we photograph</h1>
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
        <label className="panel-span">Search<input name="q" placeholder="Name, email, phone, booking ID" defaultValue={query} /></label>
        <button className="panel-button">Search</button>
      </form>
      <form className="panel-form" onSubmit={create}>
        <label>Name<input name="name" required /></label>
        <label>Email<input name="email" type="email" required /></label>
        <label>Phone<input name="phone" required /></label>
        <label>Address<input name="address" /></label>
        <label>Bride<input name="brideName" /></label>
        <label>Groom<input name="groomName" /></label>
        <label>Bride phone<input name="bridePhone" /></label>
        <label>Groom phone<input name="groomPhone" /></label>
        <label className="panel-span">Client notes<textarea name="notes" /></label>
        <label className="panel-span">Internal notes<textarea name="internalNotes" /></label>
        <button className="panel-button">Create client &amp; login</button>
      </form>
      {credentials && (
        <section className="panel-section">
          <p>Login email: {credentials.email}</p>
          <p>Temporary password: {credentials.password}</p>
          <button
            type="button"
            className="panel-button"
            onClick={() => navigator.clipboard.writeText(`Email: ${credentials.email}\nPassword: ${credentials.password}`).then(() => setMessage("Credentials copied."))}
          >
            Copy credentials
          </button>
        </section>
      )}
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      <div className="panel-list">
        {clients.length === 0 && <p className="panel-status">No clients match this search.</p>}
        {clients.map((client) => (
          <article className="panel-section" key={client.id}>
            <div>
              <Link href={`/admin/clients/${client.id}`}>{client.name}</Link>
              <p>{client.bookingId} · {client.email}{client.phone ? ` · ${client.phone}` : ""}</p>
            </div>
            <span className="tag">{client.status}</span>
          </article>
        ))}
      </div>
    </>
  );
}