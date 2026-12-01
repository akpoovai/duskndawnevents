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

  useEffect(() => {
    if (!session) return;
    call("/api/client/albums")
      .then((data) => setRows(data as unknown as AlbumCard[]))
      .catch((reason) => setError(reason.message));
  }, [session, call]);

  return (
    <>
      <p className="panel-kicker">Albums</p>
      <h1>Your album proofs</h1>
      {error && <p className="panel-error">{error}</p>}
      <div className="compact-card-grid">
        {rows.length === 0 && <p className="panel-status">Albums will appear here when the studio sends them for review.</p>}
        {rows.map((row) => (
          <Link className="compact-gallery-card" href={`/client/albums/${row.id}`} key={row.id}>
            <h2>{row.title}</h2>
            <p className="panel-kicker">{row.eventName}</p>
            <p>
              {row.pageCount} pages · {row.approvalProgress.approved}/{row.approvalProgress.total} approved
            </p>
            <p>{ALBUM_REVIEW_STATUS_LABELS[row.reviewStatus] ?? row.reviewStatus}</p>
            {row.reviewStatus === "finally_approved" && (
              <p>{ALBUM_PRODUCTION_STATUS_LABELS[row.productionStatus] ?? row.productionStatus}</p>
            )}
            <span className="panel-kicker">{new Date(row.updatedAt).toLocaleString()}</span>
          </Link>
        ))}
      </div>
    </>
  );
}