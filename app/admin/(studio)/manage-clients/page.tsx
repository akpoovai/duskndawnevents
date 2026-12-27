"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";
import "./manage-clients.css";

type ManageClient = {
  id: string;
  name: string;
  email: string;
  eventCount: number;
  selectionTotal: number;
  galleryStatus: "ongoing_selection" | "album_issued";
  weddingDate: string;
  unseenCompletion: boolean;
  unseenGalleryCompletions?: number;
  pendingDownload: boolean;
  selectionSubmitted?: boolean;
};

const STATUS_LABEL = {
  ongoing_selection: "Ongoing selection",
  album_issued: "Album issued",
} as const;

function formatEventDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || "Date not set";
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function ManageClientsPage() {
  const { call, session } = usePortalContext();
  const [clients, setClients] = useState<ManageClient[]>([]);
  const [unseenCompletions, setUnseenCompletions] = useState(0);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    const params = new URLSearchParams();
    if (filter !== "all") params.set("status", filter);
    const path = params.size ? `/api/admin/manage-clients?${params}` : "/api/admin/manage-clients";
    setLoading(true);
    setError("");
    call(path)
      .then((data) => {
        const payload = data as { clients?: ManageClient[]; unseenCompletions?: number };
        if (Array.isArray(data)) {
          setClients(data as ManageClient[]);
          setUnseenCompletions(0);
          return;
        }
        setClients(payload.clients ?? []);
        setUnseenCompletions(Number(payload.unseenCompletions ?? 0));
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load clients."))
      .finally(() => setLoading(false));
  }, [session, call, filter]);

  const summary = useMemo(() => {
    return {
      galleries: clients.reduce((sum, client) => sum + client.eventCount, 0),
      ongoing: clients.filter((client) => client.galleryStatus === "ongoing_selection").length,
      issued: clients.filter((client) => client.galleryStatus === "album_issued").length,
      downloads: clients.filter((client) => client.pendingDownload).length,
    };
  }, [clients]);

  const reviewClients = clients.filter((client) => client.unseenCompletion);
  const downloadClients = clients.filter((client) => client.pendingDownload);
  const reviewInView = reviewClients.reduce((sum, client) => sum + Number(client.unseenGalleryCompletions ?? (client.unseenCompletion ? 1 : 0)), 0);

  return (
    <div className="manage-board">
      <header className="manage-header">
        <div>
          <p className="manage-kicker">Gallery control</p>
          <h1>Manage Clients</h1>
          <p className="manage-lead">Manage client galleries and photo-selection activity.</p>
        </div>
        <div className="manage-filters">
          <label className="manage-filter">
            Filter
            <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Client status filter">
              <option value="all">All clients</option>
              <option value="ongoing_selection">Ongoing selection</option>
              <option value="album_issued">Album issued</option>
            </select>
          </label>
        </div>
      </header>

      {error ? <p className="manage-error" role="alert">{error}</p> : null}

      {!loading && !error ? (
      <section className="manage-summary compact-tile-grid" aria-label="Gallery summary">
        <article><span>Clients</span><strong>{clients.length}</strong></article>
        <article><span>Galleries</span><strong>{summary.galleries}</strong></article>
        <article><span>Ongoing</span><strong>{summary.ongoing}</strong></article>
        <article><span>Album issued</span><strong>{summary.issued}</strong></article>
        <article><span>Awaiting approval</span><strong>{summary.downloads}</strong></article>
      </section>
      ) : null}

      {!loading && (unseenCompletions > 0 || downloadClients.length > 0) ? (
        <section className="manage-alerts" aria-label="Gallery notifications">
          {unseenCompletions > 0 ? (
            <div className="manage-alert manage-alert--review">
              <p>
                {unseenCompletions} new client selection{unseenCompletions === 1 ? "" : "s"} to review
              </p>
              {reviewClients.length > 0 ? (
                <ul>
                  {reviewClients.map((client) => (
                    <li key={client.id}>
                      <Link href={`/admin/manage-clients/${client.id}`}>{client.name}</Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {filter !== "all" && unseenCompletions > reviewInView ? (
                <p className="manage-note">Some completed selections are outside this filter.</p>
              ) : null}
            </div>
          ) : null}
          {downloadClients.length > 0 ? (
            <div className="manage-alert manage-alert--download">
              <p>Pending download approval</p>
              <ul>
                {downloadClients.map((client) => (
                  <li key={client.id}>
                    <Link href={`/admin/manage-clients/${client.id}`}>Download request · {client.name}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {loading ? (
        <div className="manage-grid" aria-hidden>
          {Array.from({ length: 6 }, (_, index) => (
            <div className="manage-skeleton" key={index}>
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : null}

      {!loading && !error && clients.length === 0 ? (
        <p className="manage-empty">No client galleries in this view.</p>
      ) : null}

      {!loading && clients.length > 0 ? (
        <div className="manage-grid compact-tile-grid">
          {clients.map((client) => (
            <Link className="manage-card" href={`/admin/manage-clients/${client.id}`} key={client.id}>
              <div className="manage-card-top">
                <h2>{client.name}</h2>
                {client.selectionSubmitted ? (
                  <span className="manage-selection-dot" title="Selection submitted" aria-label="Selection submitted" />
                ) : null}
              </div>
              <p className="manage-date">{formatEventDate(client.weddingDate)}</p>
              <p className="manage-count">
                <strong>{client.selectionTotal}</strong>
                selected
              </p>
              <div className="manage-card-foot">
                <span className={client.galleryStatus === "album_issued" ? "manage-status manage-status--issued" : "manage-status manage-status--ongoing"}>
                  {STATUS_LABEL[client.galleryStatus]}
                </span>
                {client.unseenCompletion ? <span className="manage-chip manage-chip--review">To review</span> : null}
                {client.pendingDownload ? <span className="manage-chip manage-chip--download">Download request</span> : null}
              </div>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
