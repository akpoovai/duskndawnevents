"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type ClientRow = { id: string; name: string; email: string; phone: string; status: string; createdAt: number };

export default function ClientsPage() {
  const { call, session } = usePortalContext();
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");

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
    setPassword("");
    try {
      const result = await call("/api/admin/clients", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone"),
          notes: form.get("notes"),
        }),
      });
      setPassword(String(result.temporaryPassword ?? ""));
      setMessage("Client account created. Share this password once. It will not be shown again.");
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
      <form className="panel-form" onSubmit={(event) => { setQuery(String(new FormData(event.currentTarget).get("q") ?? "")); event.preventDefault(); load(String(new FormData(event.currentTarget).get("q") ?? "")).catch((reason) => setError(reason.message)); }}>
        <label className="panel-span">Search<input name="q" placeholder="Name, email, or phone" /></label>
        <button className="panel-button">Search</button>
      </form>
      <form className="panel-form" onSubmit={create}>
        <label>Name<input name="name" required /></label>
        <label>Email<input name="email" type="email" required /></label>
        <label>Phone<input name="phone" /></label>
        <label>Notes<textarea name="notes" /></label>
        <button className="panel-button">Create client</button>
      </form>
      {message && <p className="panel-success">{message}</p>}
      {password && <p className="panel-section">Temporary password: {password}</p>}
      {error && <p className="panel-error">{error}</p>}
      <div className="panel-list">
        {clients.length === 0 && <p className="panel-status">No clients match this search.</p>}
        {clients.map((client) => (
          <article className="panel-section" key={client.id}>
            <div>
              <Link href={`/admin/clients/${client.id}`}>{client.name}</Link>
              <p>{client.email}{client.phone ? ` · ${client.phone}` : ""}</p>
            </div>
            <span className="tag">{client.status}</span>
          </article>
        ))}
      </div>
    </>
  );
}
