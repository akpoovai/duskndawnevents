"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ALBUM_PAGE_STATUS_LABELS } from "../../lib/panel-constants";

export type AlbumViewerPage = {
  id: string;
  pageNumber: number;
  pageStatus: string;
  clientComment: string;
  imageUrl: string | null;
  updatedSinceReview: boolean;
  revision: number;
};

type Props = {
  pages: AlbumViewerPage[];
  mode: "admin" | "client";
  onApprove?: (pageId: string) => Promise<void>;
  onRequestChanges?: (pageId: string, comment: string) => Promise<void>;
};

export function AlbumViewer({ pages, mode, onApprove, onRequestChanges }: Props) {
  const sorted = useMemo(() => [...pages].sort((a, b) => a.pageNumber - b.pageNumber), [pages]);
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const current = sorted[index];

  const go = useCallback(
    (next: number) => {
      if (!sorted.length) return;
      setIndex(Math.max(0, Math.min(sorted.length - 1, next)));
      setComment("");
      setZoomed(false);
    },
    [sorted.length],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") go(index - 1);
      if (event.key === "ArrowRight") go(index + 1);
      if (event.key === "Escape") setFullscreen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index]);

  const progress = useMemo(() => {
    const total = sorted.length;
    const approved = sorted.filter((page) => page.pageStatus === "approved").length;
    const changes = sorted.filter((page) => page.pageStatus === "changes_requested").length;
    const awaiting = total - approved - changes;
    return { total, approved, changes, awaiting };
  }, [sorted]);

  if (!sorted.length) {
    return <p className="panel-status">No album pages yet.</p>;
  }

  return (
    <section className={`album-viewer${fullscreen ? " is-fullscreen" : ""}`}>
      <div className="album-progress">
        <p className="panel-kicker">Approval progress</p>
        <p>
          {progress.approved} approved · {progress.changes} changes · {progress.awaiting} awaiting · {progress.total} total
        </p>
        <div className="album-progress-bar" role="progressbar" aria-valuenow={progress.approved} aria-valuemin={0} aria-valuemax={progress.total}>
          <span style={{ width: `${progress.total ? (progress.approved / progress.total) * 100 : 0}%` }} />
        </div>
      </div>

      <div className="album-viewer-stage">
        <div className="album-viewer-main">
          <p className="panel-kicker">
            Page {current.pageNumber} of {sorted.length} · {ALBUM_PAGE_STATUS_LABELS[current.pageStatus] ?? current.pageStatus}
            {current.updatedSinceReview ? " · Updated" : ""}
          </p>
          <div className={`album-page-frame${zoomed ? " is-zoomed" : ""}`}>
            {current.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current.imageUrl} alt={`Page ${current.pageNumber}`} onClick={() => setZoomed((value) => !value)} />
            ) : (
              <p className="panel-status">Loading preview…</p>
            )}
          </div>
          <div className="album-viewer-toolbar">
            <button className="panel-button-quiet" type="button" disabled={index === 0} onClick={() => go(index - 1)}>
              Previous
            </button>
            <label>
              Jump to
              <select value={index} onChange={(event) => go(Number(event.target.value))}>
                {sorted.map((page, i) => (
                  <option key={page.id} value={i}>
                    Page {page.pageNumber}
                  </option>
                ))}
              </select>
            </label>
            <button className="panel-button-quiet" type="button" onClick={() => setFullscreen((value) => !value)}>
              {fullscreen ? "Exit fullscreen" : "Fullscreen"}
            </button>
            <button className="panel-button-quiet" type="button" disabled={index >= sorted.length - 1} onClick={() => go(index + 1)}>
              Next
            </button>
          </div>
        </div>

        {mode === "client" && (
          <div className="album-review-actions">
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Describe changes if requesting revisions (required)"
            />
            <div className="album-review-buttons">
              <button
                className="panel-button"
                type="button"
                disabled={busy || current.pageStatus === "approved"}
                onClick={() => {
                  if (!onApprove) return;
                  setBusy(true);
                  onApprove(current.id)
                    .then(() => go(index))
                    .finally(() => setBusy(false));
                }}
              >
                Approve page
              </button>
              <button
                className="panel-button-quiet"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!onRequestChanges) return;
                  setBusy(true);
                  onRequestChanges(current.id, comment)
                    .then(() => go(index))
                    .finally(() => setBusy(false));
                }}
              >
                Request changes
              </button>
            </div>
          </div>
        )}

        {mode === "admin" && current.clientComment && (
          <article className="panel-section">
            <p className="panel-kicker">Client revision note</p>
            <p>{current.clientComment}</p>
          </article>
        )}
      </div>

      <div className="album-thumb-strip">
        {sorted.map((page, i) => (
          <button
            key={page.id}
            type="button"
            className={`album-thumb${i === index ? " is-active" : ""} ${statusClassFor(page.pageStatus)}`}
            onClick={() => go(i)}
          >
            <span className="album-thumb-label">P{page.pageNumber}</span>
            {page.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={page.imageUrl} alt="" />
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

function statusClassFor(status: string) {
  if (status === "approved") return "album-thumb--approved";
  if (status === "changes_requested") return "album-thumb--changes";
  return "album-thumb--awaiting";
}