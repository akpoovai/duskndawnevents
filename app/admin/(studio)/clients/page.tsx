"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { CLIENT_RELATIONSHIP_LABELS } from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";

type DirectoryRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  relationshipStatus: string;
  eventCount: number;
  galleryCount: number;
  albumCount: number;
  pendingAlbumApprovals: number;
  latestEventDate: string;
  nextEventDate: string;
  createdAt: number;
  lastActivityAt: number;
};

export default function ClientsPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ directory: "1", sort, filter, q: query });
    const data = await call(`/api/admin/clients?${params}`);
    setRows(data as unknown as DirectoryRow[]);
  }, [call, query, filter, sort]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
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
          relationshipStatus: "lead",
        }),
      });
      setCredentials({ email: String((result.client as { email: string }).email), password: String(result.temporaryPassword ?? "") });
      setMessage("Client created.");
      event.currentTarget.reset();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the client.");
    }
  }

  return (
    <>
      <header className="panel-head panel-head--split">
        <div>
          <p className="panel-kicker">Client management</p>
          <h1>Clients</h1>
        </div>
        <div className="panel-actions">
          <Link className="panel-button-quiet" href="/admin/client-records">
            Deleted records
          </Link>
          <button className="panel-button" type="button" onClick={() => setShowCreate((value) => !value)}>
            {showCreate ? "Hide create form" : "Create client"}
          </button>
        </div>
      </header>

      <form
        className="panel-form panel-form--compact"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(String(new FormData(e.currentTarget).get("q") ?? ""));
        }}
      >
        <label className="panel-span">
          Search
          <input name="q" placeholder="Name, phone, or email…" defaultValue={query} />
        </label>
        <label>
          Filter
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All</option>
            <option value="lead">Lead</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
            <option value="upcoming">Upcoming events</option>
            <option value="pending_album">Pending album review</option>
          </select>
        </label>
        <label>
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">Recently created</option>
            <option value="name">Name</option>
            <option value="upcoming">Upcoming event</option>
            <option value="activity">Recent activity</option>
          </select>
        </label>
        <button className="panel-button-quiet" type="submit">
          Apply
        </button>
      </form>

      {showCreate && (
        <form className="panel-form panel-section" onSubmit={create}>
          <label>Name<input name="name" required /></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>Phone<input name="phone" required /></label>
          <label>Address<input name="address" /></label>
          <label>Bride<input name="brideName" /></label>
          <label>Groom<input name="groomName" /></label>
          <button className="panel-button">Create client &amp; login</button>
        </form>
      )}

      {credentials && (
        <p className="panel-section">
          Login: {credentials.email} · Password: {credentials.password}
        </p>
      )}
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}

      <div className="panel-table-wrap">
        <table className="panel-table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Contact</th>
              <th>Status</th>
              <th>Events</th>
              <th>Galleries</th>
              <th>Albums</th>
              <th>Latest event</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="panel-status">
                  No clients match this view.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/admin/clients/${row.id}`}>{row.name}</Link>
                  {row.pendingAlbumApprovals > 0 && (
                    <span className="tag"> {row.pendingAlbumApprovals} album review</span>
                  )}
                </td>
                <td>
                  {row.phone}
                  <br />
                  <span className="panel-kicker">{row.email}</span>
                </td>
                <td>{CLIENT_RELATIONSHIP_LABELS[row.relationshipStatus] ?? row.relationshipStatus}</td>
                <td>{row.eventCount}</td>
                <td>{row.galleryCount}</td>
                <td>{row.albumCount}</td>
                <td>{row.latestEventDate || "—"}</td>
                <td>{new Date(row.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}