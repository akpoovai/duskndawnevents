"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { measureThumbnailCssWidth, thumbnailPixelWidth } from "../../lib/gallery-thumbnail";
import { lightboxPixelWidth } from "../../lib/lightbox-preview";
import { usePortalContext } from "./portal";

export type MediaRecord = {
  assetId: string;
  filename: string;
  contentType: string;
  subGalleryId?: string;
  status?: string;
  selected?: boolean;
  favourite?: boolean;
  downloaded?: boolean;
  downloadable?: boolean;
  finalState?: "current" | "needs_review";
};

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

function HeartGlyph({ active }: { active: boolean }) {
  return (
    <svg className="photo-icon-glyph" width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <path
        d="M12 20.8S5 16.2 5 10.2a4.2 4.2 0 0 1 7.4-2.6A4.2 4.2 0 0 1 19 10.2c0 6-7 10.6-7 10.6z"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ReplaceGlyph() {
  return (
    <svg className="photo-icon-glyph" width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <path
        d="M4 12a8 8 0 0 1 13.3-5.9M20 12a8 8 0 0 1-13.3 5.9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path d="M15 6h4.5V1.5M9 18H4.5v4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TrashGlyph() {
  return (
    <svg className="photo-icon-glyph" width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <path d="M4 6h16M9 6V4.5h6V6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M7 6l.9 14h8.2l.9-14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M10 10v7M14 10v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function DownloadGlyph() {
  return (
    <svg className="photo-icon-glyph" width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 4v11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m7 11 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 19h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function SelectGlyph({ active }: { active: boolean }) {
  return (
    <svg className="photo-icon-glyph" width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <path
        d="M6.5 12.2 10 15.7 17.5 8.2"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.4 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MediaGrid({
  items,
  call,
  selectable,
  downloads,
  compactIcons,
  showSelectionBadges,
  onSelect,
  onFavourite,
  onDelete,
  onReplace,
  onMove,
  onFinal,
  subGalleries,
  staffPhotoManagement,
  onReplaceFile,
}: {
  items: MediaRecord[];
  call: Call;
  selectable?: boolean;
  downloads?: boolean;
  compactIcons?: boolean;
  showSelectionBadges?: boolean;
  staffPhotoManagement?: boolean;
  onSelect?: (assetId: string, selected: boolean) => Promise<void>;
  onFavourite?: (assetId: string, favourite: boolean) => Promise<void>;
  onDelete?: (assetId: string) => Promise<void>;
  onReplace?: (assetId: string) => void;
  onReplaceFile?: (assetId: string, file: File) => Promise<void>;
  onMove?: (assetId: string, subGalleryId: string) => Promise<void>;
  onFinal?: (assetId: string, include: boolean) => Promise<void>;
  subGalleries?: { id: string; name: string }[];
}) {
  const { user } = usePortalContext();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const urlsRef = useRef<Record<string, string>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [urlErrors, setUrlErrors] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<{ assetId: string; src: string } | null>(null);
  const [playback, setPlayback] = useState<{ assetId: string; src: string; error: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [downloadErrors, setDownloadErrors] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState(24);
  const [pendingDelete, setPendingDelete] = useState<MediaRecord | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<string | null>(null);
  const shown = items.slice(0, visible);
  const iconBar = compactIcons || staffPhotoManagement;
  const clientCompactOverlay = compactIcons && !staffPhotoManagement;
  const pageKey = shown.map((item) => `${item.assetId}:${item.contentType}`).join("|");

  const originalUrl = useCallback(
    async (assetId: string) => {
      const data = await call(`/api/media/${assetId}`);
      return String(data.url);
    },
    [call],
  );

  const previewBlob = useCallback(
    async (assetId: string, width: number) => {
      if (!user) throw new Error("Sign in required.");
      const token = await user.getIdToken();
      const response = await fetch(`/api/media/${assetId}?preview=1&w=${width}`, {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!response.ok) throw new Error("preview");
      const type = response.headers.get("content-type") ?? "";
      if (!type.startsWith("image/")) throw new Error("preview");
      return response.blob();
    },
    [user],
  );

  const posterBlob = useCallback(
    async (assetId: string, width: number) => {
      if (!user) throw new Error("Sign in required.");
      const token = await user.getIdToken();
      const response = await fetch(`/api/media/${assetId}?poster=1&w=${width}`, {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!response.ok) throw new Error("The video thumbnail could not be opened.");
      const type = response.headers.get("content-type") ?? "";
      if (!type.startsWith("image/")) throw new Error("The video thumbnail could not be opened.");
      return response.blob();
    },
    [user],
  );

  const previewBatch = useCallback(
    async (assetIds: string[], width: number) => {
      if (!user) throw new Error("Sign in required.");
      const token = await user.getIdToken();
      const response = await fetch("/api/media/previews", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ assetIds, width }),
      });
      if (!response.ok) throw new Error("preview");
      return (await response.json()) as {
        items?: { assetId: string; contentType?: string; preview?: string; error?: string }[];
      };
    },
    [user],
  );

  useEffect(() => {
    let cancelled = false;
    const page = pageKey
      ? pageKey.split("|").map((entry) => {
          const split = entry.indexOf(":");
          return { assetId: entry.slice(0, split), contentType: entry.slice(split + 1) };
        })
      : [];
    const missing = page.filter((item) => !urlsRef.current[item.assetId]);
    if (missing.length === 0) return;
    const width = thumbnailPixelWidth(measureThumbnailCssWidth(gridRef.current), window.devicePixelRatio);

    async function loadMissing() {
      const entries: (readonly [string, string, string])[] = [];
      const images = missing.filter((item) => !item.contentType.startsWith("video/"));
      const batched = new Map<string, string>();
      if (images.length > 0) {
        try {
          for (let index = 0; index < images.length; index += 24) {
            const chunk = images.slice(index, index + 24).map((item) => item.assetId);
            const payload = await previewBatch(chunk, width);
            for (const item of payload.items ?? []) {
              if (!item.preview || !item.contentType?.startsWith("image/")) continue;
              const binary = atob(item.preview);
              const bytes = new Uint8Array(binary.length);
              for (let offset = 0; offset < binary.length; offset += 1) bytes[offset] = binary.charCodeAt(offset);
              batched.set(item.assetId, URL.createObjectURL(new Blob([bytes], { type: item.contentType })));
            }
          }
        } catch {
          for (const url of batched.values()) URL.revokeObjectURL(url);
          batched.clear();
        }
      }
      for (const item of missing) {
        try {
          if (item.contentType.startsWith("video/")) {
            const blob = await posterBlob(item.assetId, width);
            entries.push([item.assetId, URL.createObjectURL(blob), ""]);
            continue;
          }
          const batchedUrl = batched.get(item.assetId);
          if (batchedUrl) {
            entries.push([item.assetId, batchedUrl, ""]);
            continue;
          }
          const blob = await previewBlob(item.assetId, width);
          entries.push([item.assetId, URL.createObjectURL(blob), ""]);
        } catch (error) {
          if (!item.contentType.startsWith("video/")) {
            try {
              entries.push([item.assetId, await originalUrl(item.assetId), ""]);
            } catch (fallbackError) {
              const message =
                fallbackError instanceof Error && fallbackError.message ? fallbackError.message : "The photo could not be opened.";
              entries.push([item.assetId, "", message]);
            }
            continue;
          }
          const message = error instanceof Error && error.message ? error.message : "The video thumbnail could not be opened.";
          entries.push([item.assetId, "", message]);
        }
      }
      for (const url of batched.values()) {
        if (!entries.some((entry) => entry[1] === url)) URL.revokeObjectURL(url);
      }
      return entries;
    }

    loadMissing().then((entries) => {
      if (cancelled) {
        for (const [, url] of entries) {
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
        }
        return;
      }
      setUrls((current) => {
        for (const [assetId, url] of Object.entries(current)) {
          if (url.startsWith("blob:") && entries.some((entry) => entry[0] === assetId && entry[1] !== url)) {
            URL.revokeObjectURL(url);
          }
        }
        const next = {
          ...current,
          ...Object.fromEntries(entries.filter((entry) => entry[1]).map(([assetId, url]) => [assetId, url])),
        };
        urlsRef.current = next;
        return next;
      });
      setUrlErrors((current) => ({
        ...current,
        ...Object.fromEntries(entries.filter((entry) => entry[2]).map(([assetId, , message]) => [assetId, message])),
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [pageKey, originalUrl, previewBlob, posterBlob, previewBatch]);

  useEffect(() => {
    urlsRef.current = urls;
  }, [urls]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(urlsRef.current)) {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      }
    };
  }, []);

  async function downloadAsset(assetId: string) {
    setBusy(assetId);
    setDownloadErrors((current) => {
      const next = { ...current };
      delete next[assetId];
      return next;
    });
    try {
      const data = await call(`/api/media/${assetId}?download=1`);
      const url = String(data.url);
      const filename = String((data as { filename?: string }).filename ?? "download");
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      link.target = "_blank";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "This file could not be downloaded.";
      setDownloadErrors((current) => ({ ...current, [assetId]: message }));
    } finally {
      setBusy("");
    }
  }

  const current = open === null ? null : shown[open];
  const lightboxSrc = current && lightbox?.assetId === current.assetId ? lightbox.src : "";

  useEffect(() => {
    if (!current || current.contentType.startsWith("video/") || !user) return;
    let cancelled = false;
    const assetId = current.assetId;
    const width = lightboxPixelWidth(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    previewBlob(assetId, width)
      .then((blob) => {
        if (cancelled) return;
        setLightbox({ assetId, src: URL.createObjectURL(blob) });
      })
      .catch(() => {
        originalUrl(assetId)
          .then((url) => {
            if (!cancelled) setLightbox({ assetId, src: url });
          })
          .catch(() => {
            if (!cancelled) setLightbox({ assetId, src: urls[assetId] ?? "" });
          });
      });
    return () => {
      cancelled = true;
    };
  }, [current, originalUrl, previewBlob, urls, user]);

  useEffect(() => {
    if (!current || !current.contentType.startsWith("video/")) return;
    let cancelled = false;
    const assetId = current.assetId;
    originalUrl(assetId)
      .then((src) => {
        if (!cancelled) setPlayback({ assetId, src, error: "" });
      })
      .catch((error) => {
        if (!cancelled) {
          setPlayback({
            assetId,
            src: "",
            error: error instanceof Error && error.message ? error.message : "The video could not be opened.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [current, originalUrl]);

  useEffect(() => {
    return () => {
      if (lightbox?.src.startsWith("blob:")) URL.revokeObjectURL(lightbox.src);
    };
  }, [lightbox]);

  function openReplacePicker(assetId: string) {
    replaceTargetRef.current = assetId;
    replaceInputRef.current?.click();
  }

  return (
    <>
      {staffPhotoManagement && onReplaceFile && (
        <input
          ref={replaceInputRef}
          type="file"
          className="visually-hidden"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          onChange={(event) => {
            const file = event.target.files?.[0];
            const assetId = replaceTargetRef.current;
            event.target.value = "";
            replaceTargetRef.current = null;
            if (!file || !assetId) return;
            setBusy(assetId);
            void onReplaceFile(assetId, file)
              .catch(() => undefined)
              .finally(() => setBusy(""));
          }}
        />
      )}
      <div className="photo-grid" ref={gridRef}>
        {shown.map((item, index) => (
          <article
            className={`photo-card${iconBar ? " photo-card--icons" : ""}${staffPhotoManagement ? " photo-card--staff-manage" : ""}${clientCompactOverlay ? " photo-card--client-actions" : ""}`}
            key={item.assetId}
          >
            <div
              className={
                staffPhotoManagement || clientCompactOverlay
                  ? `photo-card-media${clientCompactOverlay ? " photo-card-media--client" : ""}`
                  : undefined
              }
            >
              <button onClick={() => setOpen(index)} aria-label={`Open ${item.filename}`}>
                {urls[item.assetId] ? (
                  <img
                    src={urls[item.assetId]}
                    alt={item.filename}
                    onError={() => {
                      if (item.contentType.startsWith("video/") || !urls[item.assetId]?.startsWith("blob:")) return;
                      originalUrl(item.assetId)
                        .then((url) => {
                          setUrls((current) => {
                            const previous = current[item.assetId];
                            if (previous?.startsWith("blob:")) URL.revokeObjectURL(previous);
                            return { ...current, [item.assetId]: url };
                          });
                        })
                        .catch(() => undefined);
                    }}
                  />
                ) : urlErrors[item.assetId] ? (
                  <span className="panel-error">{urlErrors[item.assetId]}</span>
                ) : (
                  <span className="panel-status">Loading</span>
                )}
                {showSelectionBadges && (
                  <div className="photo-badge-stack" aria-hidden={compactIcons ? true : undefined}>
                    {item.favourite ? (
                      <span className="photo-state-badge photo-state-badge--heart" title="Favourite" aria-label="Favourite">
                        ♥
                      </span>
                    ) : null}
                    {item.selected ? (
                      <span className="photo-state-badge photo-state-badge--select" title="Album selection" aria-label="Album selection">
                        ✓
                      </span>
                    ) : null}
                  </div>
                )}
              </button>
              {staffPhotoManagement && (onReplaceFile || onDelete) ? (
                <div className="photo-icon-bar photo-icon-bar--overlay" role="toolbar" aria-label={`Actions for ${item.filename}`}>
                  {onReplaceFile && item.contentType.startsWith("image/") && (
                    <button
                      type="button"
                      className="photo-icon photo-icon--replace"
                      disabled={busy === item.assetId}
                      title="Replace photograph"
                      aria-label="Replace photograph"
                      onClick={(event) => {
                        event.stopPropagation();
                        openReplacePicker(item.assetId);
                      }}
                    >
                      <ReplaceGlyph />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      className="photo-icon photo-icon--delete"
                      disabled={busy === item.assetId}
                      title="Delete photograph"
                      aria-label="Delete photograph"
                      onClick={(event) => {
                        event.stopPropagation();
                        setPendingDelete(item);
                      }}
                    >
                      <TrashGlyph />
                    </button>
                  )}
                </div>
              ) : null}
              {clientCompactOverlay ? (
                <div className="photo-icon-bar photo-icon-bar--overlay photo-icon-bar--client" role="toolbar" aria-label={`Actions for ${item.filename}`}>
                  {onFavourite && (item.contentType.startsWith("image/") || item.contentType.startsWith("video/")) && (
                    <button
                      type="button"
                      className={`photo-icon photo-icon--heart${item.favourite ? " is-on" : ""}`}
                      disabled={busy === item.assetId}
                      title={item.favourite ? "Remove favourite" : "Favourite"}
                      aria-label={item.favourite ? "Remove favourite" : "Favourite"}
                      onClick={async (event) => {
                        event.stopPropagation();
                        setBusy(item.assetId);
                        await onFavourite(item.assetId, !item.favourite).finally(() => setBusy(""));
                      }}
                    >
                      <HeartGlyph active={Boolean(item.favourite)} />
                    </button>
                  )}
                  {selectable && (item.contentType.startsWith("image/") || item.contentType.startsWith("video/")) && (
                    <button
                      type="button"
                      className={`photo-icon photo-icon--select${item.selected ? " is-on" : ""}`}
                      disabled={busy === item.assetId}
                      title={item.selected ? "Unselect for album" : "Select for album"}
                      aria-label={item.selected ? "Unselect for album" : "Select for album"}
                      onClick={async (event) => {
                        event.stopPropagation();
                        setBusy(item.assetId);
                        await onSelect?.(item.assetId, !item.selected).finally(() => setBusy(""));
                      }}
                    >
                      <SelectGlyph active={Boolean(item.selected)} />
                    </button>
                  )}
                  {downloads && item.downloadable !== false && (
                    <button
                      type="button"
                      className="photo-icon photo-icon--download"
                      disabled={busy === item.assetId}
                      title={item.contentType.startsWith("video/") ? "Download video" : "Download photograph"}
                      aria-label={item.contentType.startsWith("video/") ? "Download video" : "Download photograph"}
                      onClick={(event) => {
                        event.stopPropagation();
                        void downloadAsset(item.assetId);
                      }}
                    >
                      {busy === item.assetId ? <span className="photo-icon-busy">…</span> : <DownloadGlyph />}
                    </button>
                  )}
                </div>
              ) : null}
            </div>
            {downloadErrors[item.assetId] ? (
              <p className="photo-download-error panel-error" role="alert">
                {downloadErrors[item.assetId]}
              </p>
            ) : null}
            {iconBar && !staffPhotoManagement && !compactIcons ? (
              <div className="photo-icon-bar" role="toolbar" aria-label={`Actions for ${item.filename}`}>
                {!staffPhotoManagement && onFavourite && (item.contentType.startsWith("image/") || item.contentType.startsWith("video/")) && (
                  <button
                    type="button"
                    className={`photo-icon photo-icon--heart${item.favourite ? " is-on" : ""}`}
                    disabled={busy === item.assetId}
                    title={item.favourite ? "Remove favourite" : "Favourite"}
                    aria-label={item.favourite ? "Remove favourite" : "Favourite"}
                    onClick={async () => {
                      setBusy(item.assetId);
                      await onFavourite(item.assetId, !item.favourite).finally(() => setBusy(""));
                    }}
                  >
                    {compactIcons ? <HeartGlyph active={Boolean(item.favourite)} /> : "♥"}
                  </button>
                )}
                {!staffPhotoManagement && selectable && (item.contentType.startsWith("image/") || item.contentType.startsWith("video/")) && (
                  <button
                    type="button"
                    className={`photo-icon photo-icon--select${item.selected ? " is-on" : ""}`}
                    disabled={busy === item.assetId}
                    title={item.selected ? "Unselect for album" : "Select for album"}
                    aria-label={item.selected ? "Unselect for album" : "Select for album"}
                    onClick={async () => {
                      setBusy(item.assetId);
                      await onSelect?.(item.assetId, !item.selected).finally(() => setBusy(""));
                    }}
                  >
                    {compactIcons ? <SelectGlyph active={Boolean(item.selected)} /> : "✓"}
                  </button>
                )}
                {!staffPhotoManagement && downloads && item.downloadable !== false && (
                  <button
                    type="button"
                    className="photo-icon photo-icon--download"
                    title={item.contentType.startsWith("video/") ? "Download video" : "Download photograph"}
                    aria-label={item.contentType.startsWith("video/") ? "Download video" : "Download photograph"}
                    onClick={() => void downloadAsset(item.assetId)}
                  >
                    <DownloadGlyph />
                  </button>
                )}
                {!staffPhotoManagement && onReplace && item.contentType.startsWith("image/") && (
                  <button
                    type="button"
                    className="photo-icon photo-icon--replace"
                    title="Replace photo"
                    aria-label="Replace photo"
                    onClick={() => onReplace(item.assetId)}
                  >
                    <ReplaceGlyph />
                  </button>
                )}
                {!staffPhotoManagement && onFinal && item.contentType.startsWith("image/") && (
                  <button
                    type="button"
                    className={`photo-icon${item.finalState === "current" ? " is-on" : ""}`}
                    disabled={busy === item.assetId}
                    title={item.finalState === "current" ? "Remove from final photographs" : "Include in final photographs"}
                    aria-label={item.finalState === "current" ? "Remove from final photographs" : "Include in final photographs"}
                    onClick={async () => {
                      setBusy(item.assetId);
                      await onFinal(item.assetId, item.finalState !== "current").finally(() => setBusy(""));
                    }}
                  >
                    {item.finalState === "current" ? "−" : "+"}
                  </button>
                )}
                {!staffPhotoManagement && onDelete && (
                  <button
                    type="button"
                    className="photo-icon photo-icon--delete"
                    title="Delete"
                    aria-label="Delete"
                    onClick={() => setPendingDelete(item)}
                  >
                    <TrashGlyph />
                  </button>
                )}
              </div>
            ) : !staffPhotoManagement ? (
              <>
                {item.favourite && <span className="selected-mark">♥</span>}
                {item.selected && <span className="selected-mark">Selected</span>}
                <strong>{item.filename}</strong>
                <div>
                  {onFavourite && (item.contentType.startsWith("image/") || item.contentType.startsWith("video/")) && (
                    <button
                      className="panel-button-quiet"
                      disabled={busy === item.assetId}
                      onClick={async () => {
                        setBusy(item.assetId);
                        await onFavourite(item.assetId, !item.favourite).finally(() => setBusy(""));
                      }}
                    >
                      {item.favourite ? "Unfavourite" : "Favourite"}
                    </button>
                  )}
                  {selectable && (item.contentType.startsWith("image/") || item.contentType.startsWith("video/")) && (
                    <button
                      className="panel-button-quiet"
                      disabled={busy === item.assetId}
                      onClick={async () => {
                        setBusy(item.assetId);
                        await onSelect?.(item.assetId, !item.selected).finally(() => setBusy(""));
                      }}
                    >
                      {item.selected ? "Unselect" : "Select for album"}
                    </button>
                  )}
                  {onMove && subGalleries && (
                    <select
                      value={item.subGalleryId ?? "main"}
                      onChange={(e) => onMove(item.assetId, e.target.value)}
                      aria-label="Move to folder"
                    >
                      {subGalleries.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {downloads && item.downloadable !== false && (
                    <button className="panel-button-quiet" onClick={() => void downloadAsset(item.assetId)}>
                      Download
                    </button>
                  )}
                  {onReplace && item.contentType.startsWith("image/") && (
                    <button className="panel-button-quiet" onClick={() => onReplace(item.assetId)}>
                      Replace
                    </button>
                  )}
                  {onFinal && item.contentType.startsWith("image/") && (
                    <button
                      className="panel-button-quiet"
                      disabled={busy === item.assetId}
                      onClick={async () => {
                        setBusy(item.assetId);
                        await onFinal(item.assetId, item.finalState !== "current").finally(() => setBusy(""));
                      }}
                    >
                      {item.finalState === "current" ? "Remove from final photographs" : "Include in final photographs"}
                    </button>
                  )}
                  {item.finalState === "needs_review" && <span className="panel-kicker">Needs review</span>}
                  {onDelete && (
                    <button className="panel-button-quiet" onClick={() => setPendingDelete(item)}>
                      Delete
                    </button>
                  )}
                </div>
              </>
            ) : null}
          </article>
        ))}
      </div>
      {current && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={current.filename}>
          <button onClick={() => setOpen((index) => (index && index > 0 ? index - 1 : shown.length - 1))} aria-label="Previous">
            ‹
          </button>
          {current.contentType.startsWith("video/") ? (
            playback?.assetId === current.assetId && playback.src ? (
              <video src={playback.src} poster={urls[current.assetId]} controls autoPlay />
            ) : (
              <span className={playback?.assetId === current.assetId && playback.error ? "panel-error" : "panel-status"}>
                {playback?.assetId === current.assetId && playback.error ? playback.error : "Loading"}
              </span>
            )
          ) : lightboxSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightboxSrc} alt={current.filename} />
          ) : (
            <span className="panel-status">Loading</span>
          )}
          <button
            onClick={() => setOpen((index) => (index === null || index + 1 >= shown.length ? 0 : index + 1))}
            aria-label="Next"
          >
            ›
          </button>
          <button style={{ position: "absolute", top: 16, right: 16 }} onClick={() => setOpen(null)} aria-label="Close">
            Close
          </button>
        </div>
      )}
      {visible < items.length && (
        <button className="panel-button-quiet" onClick={() => setVisible((count) => count + 24)}>
          Show more photographs
        </button>
      )}
      {pendingDelete && (
        <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-file-title">
          <div className="panel-card">
            <h2 id="delete-file-title">Delete this file?</h2>
            <p>{pendingDelete.filename} will be removed from the gallery.</p>
            {pendingDelete.selected && (
              <p className="panel-kicker">This photo is in the client&apos;s album selection. Deleting removes that selection.</p>
            )}
            {pendingDelete.favourite && (
              <p className="panel-kicker">This photo is favourited by the client. Deleting removes the favourite.</p>
            )}
            {pendingDelete.finalState && (
              <p className="panel-kicker">This photo is in the final photographs. Deleting removes that reference after the file is removed.</p>
            )}
            <button
              className="panel-button"
              onClick={() => {
                const assetId = pendingDelete.assetId;
                setPendingDelete(null);
                void onDelete?.(assetId)?.catch(() => undefined);
              }}
            >
              Delete file
            </button>
            <button className="panel-button-quiet" onClick={() => setPendingDelete(null)}>
              Keep file
            </button>
          </div>
        </div>
      )}
    </>
  );
}