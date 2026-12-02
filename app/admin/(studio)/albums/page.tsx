"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ALBUM_PRODUCTION_STATUS_LABELS,
  ALBUM_REVIEW_STATUS_LABELS,
} from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";
import "./albums.css";

type AlbumRow = {
  id: string;
  clientName: string;
  eventName: string;
  title: string;
  pageCount: number;
  reviewStatus: string;
  productionStatus: string;
  approvalProgress: { approved: number; total: number };
  createdAt: number;
  updatedAt: number;
};

type Summary = {
  total: number;
  awaitingClientReview: number;
  revisionRequested: number;
  awaitingFinalApproval: number;
  approved: number;
  inProduction: number;
  delivered: number;
};

const REVIEW_TONE: Record<string, string> = {
  draft: "neutral",
  awaiting_client_review: "gold",
  revision_requested: "terracotta",
  awaiting_final_approval: "lavender",
  finally_approved: "sage",
  reopened: "neutral",
};

const PRODUCTION_TONE: Record<string, string> = {
  not_started: "neutral",
  sent_for_printing: "charcoal",
  printing: "charcoal",
  ready: "lavender",
  delivered: "sage",
};

function badgeClass(tone: string) {
  return `album-badge album-badge--${tone}`;
}

function progressOf(progress: { approved: number; total: number }) {
  const approved = Number.isFinite(progress.approved) ? progress.approved : 0;
  const total = Number.isFinite(progress.total) ? progress.total : 0;
  const percent = total > 0 ? Math.round((approved / total) * 100) : 0;
  return { approved, total, percent };
}

export default function AdminAlbumsPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<AlbumRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [reviewStatus, setReviewStatus] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (search = query, status = reviewStatus) => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (status !== "all") params.set("reviewStatus", status);
      const path = params.size ? `/api/admin/albums?${params}` : "/api/admin/albums";
      const [list, stats] = await Promise.all([call(path), call("/api/admin/albums?summary=1")]);
      setRows(list as unknown as AlbumRow[]);
      setSummary(stats as unknown as Summary);
    },
    [call, query, reviewStatus],
  );

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    setError("");
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load albums."))
      .finally(() => setLoading(false));
  }, [session, load]);

  const filtered = Boolean(query.trim() || reviewStatus !== "all");

  return (
    <div className="album-board">
      <header className="album-header">
        <div>
          <h1>Albums</h1>
          <p className="album-lead">Manage album design, review and delivery.</p>
        </div>
        <Link className="album-create" href="/admin/albums/new">
          Create Album
        </Link>
      </header>

      {summary && (
        <section className="album-kpis" aria-label="Album workflow summary">
          <article className="album-kpi album-kpi--gold"><span>Total</span><strong>{summary.total}</strong></article>
          <article className="album-kpi album-kpi--gold"><span>Awaiting Review</span><strong>{summary.awaitingClientReview}</strong></article>
          <article className="album-kpi album-kpi--terracotta"><span>Revisions</span><strong>{summary.revisionRequested}</strong></article>
          <article className="album-kpi album-kpi--lavender"><span>Final Approval</span><strong>{summary.awaitingFinalApproval}</strong></article>
          <article className="album-kpi album-kpi--sage"><span>Approved</span><strong>{summary.approved}</strong></article>
          <article className="album-kpi album-kpi--charcoal"><span>In Production</span><strong>{summary.inProduction}</strong></article>
          <article className="album-kpi album-kpi--sage"><span>Delivered</span><strong>{summary.delivered}</strong></article>
        </section>
      )}

      <form
        className="album-tools"
        onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("q") ?? "");
          setQuery(value);
          setLoading(true);
          setError("");
          load(value, reviewStatus)
            .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not search albums."))
            .finally(() => setLoading(false));
        }}
      >
        <label className="album-search">
          <span className="visually-hidden">Search</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16.5 20 20.5" />
          </svg>
          <input name="q" placeholder="Client, event, or album title" defaultValue={query} />
        </label>
        <label className="album-field">
          Review status
          <select value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value)} aria-label="Review status">
            <option value="all">All</option>
            {Object.entries(ALBUM_REVIEW_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="album-apply" type="submit">
          Apply
        </button>
      </form>

      {error && <p className="album-error" role="alert">{error}</p>}

      {loading ? (
        <div className="album-skeleton" aria-hidden>
          <span />
          <span />
          <span />
        </div>
      ) : rows.length === 0 ? (
        <div className="album-empty">
          <h2>{filtered ? "No matching albums." : "No albums yet."}</h2>
          <p>{filtered ? "Nothing matches this search or review status." : "Created albums will appear here."}</p>
        </div>
      ) : (
        <div className="album-table-wrap">
          <table className="album-table">
            <thead>
              <tr>
                <th>Album</th>
                <th>Client</th>
                <th>Event</th>
                <th>Pages</th>
                <th>Review</th>
                <th>Production</th>
                <th>Progress</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const progress = progressOf(row.approvalProgress);
                return (
                  <tr key={row.id}>
                    <td data-label="Album">
                      <Link className="album-title" href={`/admin/albums/${row.id}`}>{row.title}</Link>
                    </td>
                    <td data-label="Client">{row.clientName}</td>
                    <td data-label="Event">{row.eventName}</td>
                    <td data-label="Pages">{row.pageCount}</td>
                    <td data-label="Review">
                      <span className={badgeClass(REVIEW_TONE[row.reviewStatus] ?? "neutral")}>
                        {ALBUM_REVIEW_STATUS_LABELS[row.reviewStatus] ?? row.reviewStatus}
                      </span>
                    </td>
                    <td data-label="Production">
                      <span className={badgeClass(PRODUCTION_TONE[row.productionStatus] ?? "neutral")}>
                        {ALBUM_PRODUCTION_STATUS_LABELS[row.productionStatus] ?? row.productionStatus}
                      </span>
                    </td>
                    <td data-label="Progress">
                      <div className="album-progress">
                        <span className="album-progress-track">
                          <span style={{ width: `${progress.percent}%` }} />
                        </span>
                        <small>
                          {progress.approved}/{progress.total}
                          {progress.total > 0 ? ` · ${progress.percent}%` : ""}
                        </small>
                      </div>
                    </td>
                    <td data-label="Updated">{new Date(row.updatedAt).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
