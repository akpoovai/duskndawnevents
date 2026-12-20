"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlbumViewer, type AlbumViewerPage } from "../../../../components/panel/album-viewer";
import {
  ALBUM_PRODUCTION_STATUS_LABELS,
  ALBUM_REVIEW_STATUS_LABELS,
} from "../../../../lib/panel-constants";
import { ALBUM_PRODUCTION_STATUSES } from "../../../../lib/studio/constants";
import { usePortalContext } from "../../../../components/panel/portal";

type Album = {
  id: string;
  title: string;
  eventName: string;
  reviewStatus: string;
  productionStatus: string;
  approvalProgress: { approved: number; total: number; changes: number; awaiting: number };
  productionHistory: { status: string; at: number }[];
};

export default function ClientAlbumReviewPage() {
  const { call, session } = usePortalContext();
  const albumId = String(useParams().albumId ?? "");
  const [album, setAlbum] = useState<Album | null>(null);
  const [pages, setPages] = useState<AlbumViewerPage[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await call(`/api/client/albums/${albumId}`);
    setAlbum(data.album as Album);
    setPages(
      ((data.pages as AlbumViewerPage[]) ?? []).map((page) => ({
        ...page,
        hasImage: (page as { hasImage?: boolean }).hasImage === true,
      })),
    );
  }, [albumId, call]);

  useEffect(() => {
    if (!session || !albumId) return;
    load().catch((reason) => setError(reason.message));
  }, [session, albumId, load]);

  async function pageAction(action: "approve" | "request_changes", pageId: string, comment = "") {
    try {
      await call(`/api/client/albums/${albumId}`, {
        method: "POST",
        body: JSON.stringify({ action, pageId, comment }),
      });
      setError("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Request failed.");
    }
  }

  async function finalApproval() {
    if (!window.confirm("Final approval confirms the album is ready for production. Continue?")) return;
    setBusy(true);
    try {
      await call(`/api/client/albums/${albumId}`, { method: "POST", body: JSON.stringify({ action: "final_approval" }) });
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!album) {
    return (
      <div className="client-albums">
        <p className={error ? "client-albums-alert" : "client-albums-status"} role={error ? "alert" : undefined}>
          {error || "Opening album…"}
        </p>
      </div>
    );
  }

  const canFinalApprove = album.reviewStatus === "awaiting_final_approval";

  const productionSteps = ALBUM_PRODUCTION_STATUSES;

  return (
    <div className="client-albums">
      <header className="client-albums-head">
        <div>
          {album.eventName ? <p className="client-albums-kicker">{album.eventName}</p> : null}
          <h1>{album.title}</h1>
          <p className="client-albums-status">{ALBUM_REVIEW_STATUS_LABELS[album.reviewStatus] ?? album.reviewStatus}</p>
        </div>
        <Link className="client-album-back" href="/client/albums">
          All albums
        </Link>
      </header>

      {error ? <p className="client-albums-alert" role="alert">{error}</p> : null}

      {album.reviewStatus === "finally_approved" && (
        <section className="album-production-track album-production-track--client" aria-label="Production">
          {productionSteps.map((step) => (
            <span key={step} className={album.productionStatus === step ? "is-active" : ""}>
              {ALBUM_PRODUCTION_STATUS_LABELS[step]}
            </span>
          ))}
        </section>
      )}

      <AlbumViewer
        albumId={albumId}
        pages={pages}
        mode="client"
        onApprove={(pageId) => pageAction("approve", pageId)}
        onRequestChanges={(pageId, comment) => pageAction("request_changes", pageId, comment)}
      />

      {canFinalApprove && (
        <section className="client-album-final">
          <p>All pages are approved</p>
          <button type="button" disabled={busy} onClick={() => void finalApproval()}>
            Final album approval
          </button>
        </section>
      )}
    </div>
  );
}