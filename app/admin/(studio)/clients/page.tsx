"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { CLIENT_RELATIONSHIP_LABELS } from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";
import "./clients.css";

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

function formatDate(value: string) {
  if (!value) return "—";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function statusClass(status: string) {
  if (status === "lead" || status === "active" || status === "completed" || status === "archived") {
    return `directory-status directory-status--${status}`;
  }
  return "directory-status directory-status--archived";
}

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
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ directory: "1", sort, filter, q: query });
    const data = await call(`/api/admin/clients?${params}`);
    setRows(data as unknown as DirectoryRow[]);
  }, [call, query, filter, sort]);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    setError("");
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load clients."))
      .finally(() => setLoading(false));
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
    <div className="directory-board">
      <header className="directory-header">
        <div>
          <p className="directory-kicker">Client management</p>
          <h1>Clients</h1>
          <p className="directory-lead">Manage your client database and relationships.</p>
        </div>
        <div className="directory-actions">
          <Link className="directory-secondary" href="/admin/client-records">
            Client Records
          </Link>
          <button className="directory-primary" type="button" onClick={() => setShowCreate((value) => !value)}>
            {showCreate ? "Hide create form" : "Create Client"}
          </button>
        </div>
      </header>

      <form
        className="directory-tools"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(String(new FormData(event.currentTarget).get("q") ?? ""));
        }}
      >
        <label className="directory-search">
          <span className="visually-hidden">Search</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16.5 20 20.5" />
          </svg>
          <input name="q" placeholder="Search by name, phone or email." defaultValue={query} />
        </label>
        <div className="directory-controls">
          <label className="directory-field">
            Filter
            <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter clients">
              <option value="all">All</option>
              <option value="lead">Lead</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
              <option value="upcoming">Upcoming events</option>
              <option value="pending_album">Pending album review</option>
            </select>
          </label>
          <label className="directory-field">
            Sort
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort clients">
              <option value="recent">Recently created</option>
              <option value="name">Name</option>
              <option value="upcoming">Upcoming event</option>
              <option value="activity">Recent activity</option>
            </select>
          </label>
          <button className="directory-apply" type="submit">
            Apply
          </button>
        </div>
      </form>

      {showCreate && (
        <form className="directory-create" onSubmit={create}>
          <div className="directory-create-grid">
            <label className="directory-field">
              Name
              <input name="name" required />
            </label>
            <label className="directory-field">
              Email
              <input name="email" type="email" required />
            </label>
            <label className="directory-field">
              Phone
              <input name="phone" required />
            </label>
            <label className="directory-field">
              Address
              <input name="address" />
            </label>
            <label className="directory-field">
              Bride
              <input name="brideName" />
            </label>
            <label className="directory-field">
              Groom
              <input name="groomName" />
            </label>
          </div>
          <button className="directory-primary" type="submit">
            Create client &amp; login
          </button>
        </form>
      )}

      {credentials && (
        <p className="directory-note">
          Login: {credentials.email} · Password: {credentials.password}
        </p>
      )}
      {message && <p className="directory-note">{message}</p>}
      {error && <p className="directory-error" role="alert">{error}</p>}

      {loading ? (
        <div className="directory-skeleton" aria-hidden>
          <span />
          <span />
          <span />
          <span />
        </div>
      ) : null}

      {!loading && !error && rows.length === 0 ? <p className="directory-empty">No clients match this view.</p> : null}

      {!loading && rows.length > 0 ? (
        <div className="directory-table-wrap">
          <table className="directory-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Contact</th>
                <th>Status</th>
                <th>Events</th>
                <th>Galleries</th>
                <th>Albums</th>
                <th>Latest Event</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="directory-client">
                      <Link className="directory-name" href={`/admin/clients/${row.id}`}>
                        {row.name}
                      </Link>
                      {row.pendingAlbumApprovals > 0 ? (
                        <span className="directory-review">{row.pendingAlbumApprovals} album review</span>
                      ) : null}
                    </div>
                  </td>
                  <td>
                    <div className="directory-contact">
                      <span>{row.phone || "—"}</span>
                      <small>{row.email}</small>
                    </div>
                  </td>
                  <td>
                    <span className={statusClass(row.relationshipStatus)}>
                      {CLIENT_RELATIONSHIP_LABELS[row.relationshipStatus] ?? row.relationshipStatus}
                    </span>
                  </td>
                  <td className="directory-num">{row.eventCount}</td>
                  <td className="directory-num">{row.galleryCount}</td>
                  <td className="directory-num">{row.albumCount}</td>
                  <td>{formatDate(row.latestEventDate)}</td>
                  <td>
                    {row.createdAt
                      ? new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
