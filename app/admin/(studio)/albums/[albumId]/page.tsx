"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlbumPageUploader } from "../../../../components/panel/album-page-uploader";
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
  clientName: string;
  eventName: string;
  reviewStatus: string;
  productionStatus: string;
  approvalProgress: { approved: number; total: number; changes: number; awaiting: number };
  finalApprovedAt: number | null;
  productionHistory: { status: string; at: number; actorUid?: string }[];
};

export default function AdminAlbumDetailPage() {
  const { call, session } = usePortalContext();
  const albumId = String(useParams().albumId ?? "");
  const [album, setAlbum] = useState<Album | null>(null);
  const [pages, setPages] = useState<AlbumViewerPage[]>([]);
  const [error, setError] = useState("");
  const [replacePageId, setReplacePageId] = useState<string | undefined>();

  const load = useCallback(async () => {
    if (!albumId) return;
    const data = await call(`/api/admin/albums/${albumId}`);
    const albumRow = data.album as Album;
    setAlbum(albumRow);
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

  async function runAction(action: string, extra?: Record<string, unknown>) {
    await call(`/api/admin/albums/${albumId}/actions`, {
      method: "POST",
      body: JSON.stringify({ action, ...extra }),
    });
    await load();
  }

  async function deletePage(pageId: string) {
    if (!window.confirm("Delete this page?")) return;
    await call(`/api/admin/albums/${albumId}/pages/${pageId}`, { method: "DELETE" });
    await load();
  }

  async function movePage(pageId: string, direction: -1 | 1) {
    const order = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
    const index = order.findIndex((page) => page.id === pageId);
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    const swap = [...order];
    const [row] = swap.splice(index, 1);
    swap.splice(target, 0, row);
    await call(`/api/admin/albums/${albumId}/pages`, {
      method: "POST",
      body: JSON.stringify({ action: "reorder", pageIds: swap.map((page) => page.id) }),
    });
    await load();
  }

  if (!album) {
    return <p className={error ? "panel-error studio-legacy" : "panel-status studio-legacy"}>{error || "Loading album…"}</p>;
  }

  const productionSteps = ALBUM_PRODUCTION_STATUSES;
  const currentProduction = productionSteps.indexOf(album.productionStatus as (typeof productionSteps)[number]);
  const nextProduction = currentProduction >= 0 ? productionSteps[currentProduction + 1] : undefined;

  return (
    <div className="studio-legacy">
      <header className="panel-head panel-head--split">
        <div>
          <p className="panel-kicker">
            {album.clientName} · {album.eventName}
          </p>
          <h1>{album.title}</h1>
          <p>
            {ALBUM_REVIEW_STATUS_LABELS[album.reviewStatus] ?? album.reviewStatus} ·{" "}
            {ALBUM_PRODUCTION_STATUS_LABELS[album.productionStatus] ?? album.productionStatus}
          </p>
        </div>
        <Link className="panel-button-quiet" href="/admin/albums">
          All albums
        </Link>
      </header>

      {error && <p className="panel-error">{error}</p>}

      <div className="panel-actions">
        {album.reviewStatus !== "finally_approved" ? (
          <button className="panel-button" type="button" onClick={() => runAction("send_for_review").catch((e) => setError(e.message))}>
            Send for client review
          </button>
        ) : (
          <p className="panel-status">Final approval is locked. Only an owner can reopen it.</p>
        )}
        {album.reviewStatus === "finally_approved" && session?.role === "owner" && (
          <button
            className="panel-button-quiet"
            type="button"
            onClick={() => {
              const reason = window.prompt("Reason for reopening approval?")?.trim() ?? "";
              if (!reason) return;
              runAction("reopen", { reason }).catch((e) => setError(e.message));
            }}
          >
            Reopen approval
          </button>
        )}
      </div>

      {album.reviewStatus === "finally_approved" && (
        <section className="panel-section">
          <p className="panel-kicker">Production</p>
          <div className="album-production-track">
            {productionSteps.map((step) =>
              step === nextProduction ? (
                <button
                  key={step}
                  type="button"
                  className="panel-button"
                  onClick={() => runAction("production", { productionStatus: step }).catch((e) => setError(e.message))}
                >
                  {ALBUM_PRODUCTION_STATUS_LABELS[step]}
                </button>
              ) : (
                <span key={step} className={album.productionStatus === step ? "is-active" : ""}>
                  {ALBUM_PRODUCTION_STATUS_LABELS[step]}
                </span>
              ),
            )}
          </div>
          <ul className="panel-list">
            {album.productionHistory.map((row, index) => (
              <li key={`${row.status}-${index}`}>
                {ALBUM_PRODUCTION_STATUS_LABELS[row.status] ?? row.status} · {new Date(row.at).toLocaleString()}
              </li>
            ))}
          </ul>
        </section>
      )}

      <AlbumPageUploader albumId={albumId} call={call} replacePageId={replacePageId} onComplete={() => {
        setReplacePageId(undefined);
        load().catch(() => undefined);
      }} />

      <AlbumViewer albumId={albumId} pages={pages} mode="admin" />

      <section className="panel-section">
        <p className="panel-kicker">Page list</p>
        <div className="album-admin-page-list">
          {pages
            .slice()
            .sort((a, b) => a.pageNumber - b.pageNumber)
            .map((page) => (
              <article className="panel-section" key={page.id}>
                <p>
                  Page {page.pageNumber} · {page.pageStatus}
                </p>
                {page.clientComment && <p className="panel-kicker">{page.clientComment}</p>}
                <div className="panel-actions">
                  <button className="panel-button-quiet" type="button" onClick={() => setReplacePageId(page.id)}>
                    Replace
                  </button>
                  <button className="panel-button-quiet" type="button" onClick={() => movePage(page.id, -1)}>
                    Up
                  </button>
                  <button className="panel-button-quiet" type="button" onClick={() => movePage(page.id, 1)}>
                    Down
                  </button>
                  <button className="panel-button-quiet" type="button" onClick={() => deletePage(page.id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
        </div>
      </section>
    </div>
  );
}