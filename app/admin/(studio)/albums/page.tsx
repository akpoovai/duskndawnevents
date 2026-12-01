"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ALBUM_PRODUCTION_STATUS_LABELS,
  ALBUM_REVIEW_STATUS_LABELS,
} from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";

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

export default function AdminAlbumsPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<AlbumRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [reviewStatus, setReviewStatus] = useState("all");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (reviewStatus !== "all") params.set("reviewStatus", reviewStatus);
    const path = params.size ? `/api/admin/albums?${params}` : "/api/admin/albums";
    const [list, stats] = await Promise.all([call(path), call("/api/admin/albums?summary=1")]);
    setRows(list as unknown as AlbumRow[]);
    setSummary(stats as unknown as Summary);
  }, [call, query, reviewStatus]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  return (
    <>
      <header className="panel-head panel-head--split">
        <div>
          <p className="panel-kicker">Albums</p>
          <h1>Album management</h1>
        </div>
        <Link className="panel-button" href="/admin/albums/new">
          Create album
        </Link>
      </header>

      {summary && (
        <div className="panel-metrics album-metrics">
          <article><p className="panel-kicker">Total</p><p>{summary.total}</p></article>
          <article><p className="panel-kicker">Awaiting review</p><p>{summary.awaitingClientReview}</p></article>
          <article><p className="panel-kicker">Revisions</p><p>{summary.revisionRequested}</p></article>
          <article><p className="panel-kicker">Final approval</p><p>{summary.awaitingFinalApproval}</p></article>
          <article><p className="panel-kicker">Approved</p><p>{summary.approved}</p></article>
          <article><p className="panel-kicker">In production</p><p>{summary.inProduction}</p></article>
          <article><p className="panel-kicker">Delivered</p><p>{summary.delivered}</p></article>
        </div>
      )}

      <form
        className="panel-form panel-form--compact"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(String(new FormData(e.currentTarget).get("q") ?? ""));
          load().catch((reason) => setError(reason.message));
        }}
      >
        <label className="panel-span">
          Search
          <input name="q" placeholder="Client, event, album title…" defaultValue={query} />
        </label>
        <label>
          Review status
          <select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
            <option value="all">All</option>
            {Object.entries(ALBUM_REVIEW_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="panel-button-quiet" type="submit">
          Apply
        </button>
      </form>

      {error && <p className="panel-error">{error}</p>}

      <div className="panel-table-wrap">
        <table className="panel-table">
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
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="panel-status">
                  No albums yet.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/admin/albums/${row.id}`}>{row.title}</Link>
                </td>
                <td>{row.clientName}</td>
                <td>{row.eventName}</td>
                <td>{row.pageCount}</td>
                <td>{ALBUM_REVIEW_STATUS_LABELS[row.reviewStatus] ?? row.reviewStatus}</td>
                <td>{ALBUM_PRODUCTION_STATUS_LABELS[row.productionStatus] ?? row.productionStatus}</td>
                <td>
                  {row.approvalProgress.approved}/{row.approvalProgress.total}
                </td>
                <td>{new Date(row.updatedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}