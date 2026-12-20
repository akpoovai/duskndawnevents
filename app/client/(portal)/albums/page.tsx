"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ALBUM_PRODUCTION_STATUS_LABELS,
  ALBUM_REVIEW_STATUS_LABELS,
} from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";

type AlbumCard = {
  id: string;
  title: string;
  eventName: string;
  pageCount: number;
  reviewStatus: string;
  productionStatus: string;
  approvalProgress: { approved: number; total: number };
  updatedAt: number;
};

export default function ClientAlbumsPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<AlbumCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    let active = true;
    call("/api/client/albums")
      .then((data) => {
        if (active) setRows(data as unknown as AlbumCard[]);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load albums.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, call]);

  return (
    <div className="client-albums">
      <header className="client-albums-intro">
        <p className="client-albums-kicker">Albums</p>
        <h1>Your album proofs</h1>
        <p>Review the albums prepared for you.</p>
      </header>
      {error ? <p className="client-albums-alert" role="alert">{error}</p> : null}
      {loading ? <p className="client-albums-status">Loading albums…</p> : null}
      {!loading && !error && rows.length === 0 ? (
        <div className="client-albums-empty">
          <h2>No albums yet.</h2>
          <p>Albums will appear here when the studio sends them for review.</p>
        </div>
      ) : null}
      {!loading && rows.length > 0 ? (
        <div className="client-albums-grid">
          {rows.map((row) => (
            <Link className="client-album-card" href={`/client/albums/${row.id}`} key={row.id}>
              <div>
                <h2>{row.title}</h2>
                {row.eventName ? <p className="client-album-event">{row.eventName}</p> : null}
                <p className="client-album-count">
                  {row.pageCount} pages · {row.approvalProgress.approved}/{row.approvalProgress.total} approved
                </p>
              </div>
              <div className="client-album-foot">
                <span className="client-album-status">{ALBUM_REVIEW_STATUS_LABELS[row.reviewStatus] ?? row.reviewStatus}</span>
                {row.reviewStatus === "finally_approved" ? (
                  <span className="client-album-production">{ALBUM_PRODUCTION_STATUS_LABELS[row.productionStatus] ?? row.productionStatus}</span>
                ) : null}
                <span className="client-album-updated">{new Date(row.updatedAt).toLocaleString()}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}