"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { albumReviewPixelWidth, albumThumbPixelWidth } from "../../lib/album-preview";
import { ALBUM_PAGE_STATUS_LABELS } from "../../lib/panel-constants";
import { usePortalContext } from "./portal";

export type AlbumViewerPage = {
  id: string;
  pageNumber: number;
  pageStatus: string;
  clientComment: string;
  hasImage: boolean;
  updatedSinceReview: boolean;
  revision: number;
};

type Props = {
  albumId: string;
  pages: AlbumViewerPage[];
  mode: "admin" | "client";
  onApprove?: (pageId: string) => Promise<void>;
  onRequestChanges?: (pageId: string, comment: string) => Promise<void>;
};

export function AlbumViewer({ albumId, pages, mode, onApprove, onRequestChanges }: Props) {
  const { user } = usePortalContext();
  const sorted = useMemo(() => [...pages].sort((a, b) => a.pageNumber - b.pageNumber), [pages]);
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState({ key: "", src: "", error: "" });
  const [thumbSrc, setThumbSrc] = useState<Record<string, string>>({});
  const [thumbError, setThumbError] = useState<Record<string, string>>({});
  const frameRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const inflightRef = useRef<Map<string, Promise<string>>>(new Map());
  const visibleThumbs = useRef<Set<string>>(new Set());
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });

  const current = sorted[Math.min(index, Math.max(sorted.length - 1, 0))];
  const previewRoot = mode === "admin" ? "/api/admin/albums" : "/api/client/albums";

  const go = useCallback(
    (next: number) => {
      if (!sorted.length) return;
      setIndex(Math.max(0, Math.min(sorted.length - 1, next)));
      setComment("");
      setZoomed(false);
    },
    [sorted.length],
  );

  const previewBlob = useCallback(
    async (pageId: string, revision: number, width: number) => {
      if (!user) throw new Error("Sign in required.");
      const cacheKey = `${pageId}:${revision}:${width}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached) return cached;
      const pending = inflightRef.current.get(cacheKey);
      if (pending) return pending;
      const work = (async () => {
        const token = await user.getIdToken();
        const response = await fetch(`${previewRoot}/${albumId}/pages/${pageId}/preview?w=${width}`, {
          headers: { authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) throw new Error("The album page preview could not be opened.");
        const type = response.headers.get("content-type") ?? "";
        if (!type.startsWith("image/")) throw new Error("The album page preview could not be opened.");
        const url = URL.createObjectURL(await response.blob());
        cacheRef.current.set(cacheKey, url);
        return url;
      })();
      inflightRef.current.set(cacheKey, work);
      try {
        return await work;
      } finally {
        inflightRef.current.delete(cacheKey);
      }
    },
    [albumId, previewRoot, user],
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

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setFrameSize((currentSize) =>
        currentSize.width === rect.width && currentSize.height === rect.height
          ? currentSize
          : { width: rect.width, height: rect.height },
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [current?.id, fullscreen, zoomed]);

  const reviewKey = current
    ? `${current.id}:${current.revision}:${zoomed || fullscreen ? "full" : "frame"}:${Math.round(frameSize.width)}x${Math.round(frameSize.height)}`
    : "";

  useEffect(() => {
    if (!current?.hasImage || !user) return;
    if (frameSize.width <= 0 && frameSize.height <= 0) return;
    let cancelled = false;
    const width = albumReviewPixelWidth(
      frameSize.width,
      frameSize.height,
      window.innerWidth,
      window.innerHeight,
      window.devicePixelRatio,
      zoomed || fullscreen,
    );
    previewBlob(current.id, current.revision, width)
      .then((url) => {
        if (!cancelled) setReview({ key: reviewKey, src: url, error: "" });
      })
      .catch(() => {
        if (!cancelled) setReview({ key: reviewKey, src: "", error: "The album page preview could not be opened." });
      });
    return () => {
      cancelled = true;
    };
  }, [current, frameSize.height, frameSize.width, fullscreen, previewBlob, reviewKey, user, zoomed]);

  const reviewSrc = current?.hasImage && review.key === reviewKey ? review.src : "";
  const reviewError =
    current && !current.hasImage
      ? "The album page preview could not be opened."
      : review.key === reviewKey
        ? review.error
        : "";

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !user) return;
    const buttons = [...strip.querySelectorAll<HTMLElement>("[data-album-page]")];
    const loadThumb = (pageId: string) => {
      const page = sorted.find((row) => row.id === pageId);
      if (!page?.hasImage) return;
      const width = albumThumbPixelWidth(72, window.devicePixelRatio);
      previewBlob(page.id, page.revision, width)
        .then((url) => {
          setThumbSrc((currentThumbs) => ({ ...currentThumbs, [page.id]: url }));
          setThumbError((currentErrors) => {
            if (!currentErrors[page.id]) return currentErrors;
            const next = { ...currentErrors };
            delete next[page.id];
            return next;
          });
        })
        .catch(() => {
          setThumbError((currentErrors) => ({ ...currentErrors, [page.id]: "Preview unavailable" }));
        });
    };

    if (typeof IntersectionObserver === "undefined") {
      for (const page of sorted) loadThumb(page.id);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const pageId = entry.target.getAttribute("data-album-page");
          if (!pageId) continue;
          if (entry.isIntersecting) {
            visibleThumbs.current.add(pageId);
            loadThumb(pageId);
          } else {
            visibleThumbs.current.delete(pageId);
          }
        }
      },
      { root: strip, rootMargin: "80px", threshold: 0.01 },
    );
    for (const button of buttons) observer.observe(button);
    return () => observer.disconnect();
  }, [previewBlob, sorted, user]);

  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      for (const url of cache.values()) URL.revokeObjectURL(url);
      cache.clear();
    };
  }, []);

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
          <div className={`album-page-frame${zoomed ? " is-zoomed" : ""}`} ref={frameRef}>
            {reviewSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={reviewSrc} alt={`Page ${current.pageNumber}`} onClick={() => setZoomed((value) => !value)} />
            ) : (
              <p className={reviewError ? "panel-error" : "panel-status"}>{reviewError || "Loading preview…"}</p>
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

      <div className="album-thumb-strip" ref={stripRef}>
        {sorted.map((page, i) => (
          <button
            key={page.id}
            type="button"
            data-album-page={page.id}
            className={`album-thumb${i === index ? " is-active" : ""} ${statusClassFor(page.pageStatus)}`}
            onClick={() => go(i)}
          >
            <span className="album-thumb-label">P{page.pageNumber}</span>
            {thumbSrc[page.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbSrc[page.id]} alt="" />
            ) : (
              <span className="panel-status">{thumbError[page.id] ?? ""}</span>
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
