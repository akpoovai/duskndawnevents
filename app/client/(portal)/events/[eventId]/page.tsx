"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { GalleryLockedScreen } from "../../../../components/panel/gallery-locked-screen";
import { ClientDownloadPermissionBar } from "../../../../components/panel/download-permission-status";
import { MediaGrid, type MediaRecord } from "../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../components/panel/portal";
import "./gallery.css";

type Gallery = {
  event: {
    name: string;
    date: string;
    location: string;
    selectionLimit: number;
    selectionEnabled: boolean;
    downloadsEnabled: boolean;
    allowGalleryZip: boolean;
    selectionsLocked: boolean;
    selectionDeadline: string;
    galleryExpiryDate: string;
  };
  subGalleries: { id: string; name: string; date?: string }[];
  album: { status: string; clientNotes: string };
  media: MediaRecord[];
  selectedCount: number;
  remaining: number;
  downloadLimit: number;
  downloadCount: number;
  downloadsRemaining: number | null;
  favouriteCount: number;
  favouriteLimit: number;
};

function formatDay(value: string) {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

type GalleryFilter = "all" | "favourites" | "selected" | "downloads";

export default function ClientGalleryPage() {
  const params = useParams<{ eventId: string }>();
  const { call, session } = usePortalContext();
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [subGalleryId, setSubGalleryId] = useState<string>("");
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const [albumNotes, setAlbumNotes] = useState("");
  const [designUrl, setDesignUrl] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [lockedMeta, setLockedMeta] = useState<{ name: string; completedAt: number | null }>({ name: "", completedAt: null });
  const [confirmText, setConfirmText] = useState("");
  const [downloadStatus, setDownloadStatus] = useState("none");
  const [downloadBusy, setDownloadBusy] = useState(false);
  const openedFromFirstResponse = useRef(false);

  const applyGallery = useCallback((data: Gallery, folderId: string) => {
    const media = folderId
      ? data.media.filter((item) => (item.subGalleryId ?? "main") === folderId)
      : data.media;
    setGallery({ ...data, media });
    setLocked(false);
    setDownloadStatus(String((data as Gallery & { downloadPermissionStatus?: string }).downloadPermissionStatus ?? "none"));
  }, []);

  const showLockedGallery = useCallback(async () => {
    setLocked(true);
    setGallery(null);
    const home = await call("/api/client/home");
    const row = ((home as { galleries?: { id: string; name: string; selectionCompletedAt?: number }[] }).galleries ?? []).find(
      (item) => item.id === params.eventId,
    );
    setLockedMeta({
      name: row?.name ?? "",
      completedAt: row?.selectionCompletedAt ?? null,
    });
  }, [call, params.eventId]);

  const loadAlbum = useCallback(async () => {
    const albumData = await call(`/api/client/events/${params.eventId}/album`);
    setDesignUrl(albumData.designUrl ? String(albumData.designUrl) : null);
  }, [call, params.eventId]);

  const load = useCallback(async () => {
    const query = subGalleryId ? `?subGalleryId=${encodeURIComponent(subGalleryId)}` : "";
    try {
      const data = await call(`/api/client/events/${params.eventId}${query}`);
      setGallery(data as unknown as Gallery);
      setLocked(false);
      setDownloadStatus(String((data as { downloadPermissionStatus?: string }).downloadPermissionStatus ?? "none"));
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "";
      if (msg.toLowerCase().includes("locked")) {
        await showLockedGallery();
        return;
      }
      throw reason;
    }
    await loadAlbum();
  }, [call, params.eventId, subGalleryId, showLockedGallery, loadAlbum]);

  useEffect(() => {
    if (!session || locked || subGalleryId) return;
    let active = true;
    call(`/api/client/events/${params.eventId}`)
      .then(async (data) => {
        if (!active) return;
        const galleryData = data as unknown as Gallery;
        const firstFolderId = galleryData.subGalleries?.[0]?.id ?? "";
        applyGallery(galleryData, firstFolderId);
        if (firstFolderId) {
          openedFromFirstResponse.current = true;
          setSubGalleryId(firstFolderId);
        }
        await loadAlbum();
      })
      .catch(async (reason) => {
        if (!active) return;
        const msg = reason instanceof Error ? reason.message : "";
        if (msg.toLowerCase().includes("locked")) {
          await showLockedGallery();
          return;
        }
        setError(msg);
      });
    return () => {
      active = false;
    };
  }, [session, call, params.eventId, subGalleryId, locked, applyGallery, loadAlbum, showLockedGallery]);

  useEffect(() => {
    if (!session || !subGalleryId) return;
    if (openedFromFirstResponse.current) {
      openedFromFirstResponse.current = false;
      return;
    }
    load().catch((reason) => setError(reason.message));
  }, [session, load, subGalleryId]);

  const filteredMedia = useMemo(() => {
    if (!gallery) return [];
    const base = gallery.media;
    if (filter === "favourites") return base.filter((item) => item.favourite);
    if (filter === "selected") return base.filter((item) => item.selected);
    if (filter === "downloads") return base.filter((item) => item.downloaded);
    return base;
  }, [gallery, filter]);

  if (locked) {
    return (
      <div className="client-event">
        <GalleryLockedScreen eventName={lockedMeta.name} completedAt={lockedMeta.completedAt} />
      </div>
    );
  }
  if (!gallery) {
    return (
      <div className="client-event">
        <p className={error ? "client-event-alert" : "client-event-loading"}>{error || "Loading your photographs…"}</p>
      </div>
    );
  }
  const { event } = gallery;
  const photos = gallery.media.filter((item) => item.contentType.startsWith("image/"));
  const eventDate = formatDay(event.date);
  const eventLocation = event.location?.trim() ?? "";
  const eventMeta = [eventDate, eventLocation].filter(Boolean).join(" · ");

  async function requestDownloadPermission() {
    setError("");
    setMessage("");
    setDownloadBusy(true);
    try {
      await call(`/api/client/events/${params.eventId}/download-request`, { method: "POST" });
      setDownloadStatus("pending");
      setMessage("Download request sent. We will notify you when it is reviewed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit download request.");
    } finally {
      setDownloadBusy(false);
    }
  }

  return (
    <div className="client-event">
      <header className="client-event-intro">
        <h1>{event.name}</h1>
        {eventMeta ? <p className="client-event-meta">{eventMeta}</p> : null}
      </header>

      <div className="client-event-controls">
        {event.selectionEnabled && (
          <section className="client-event-summary" aria-label="Photo selection">
            <article>
              <p>Selected photos</p>
              <strong>
                {gallery.selectedCount}
                <span>/ {event.selectionLimit}</span>
              </strong>
            </article>
            <article>
              <p>Remaining selections</p>
              <strong>{gallery.remaining}</strong>
            </article>
            <article>
              <p>Favourite photos</p>
              <strong>
                {gallery.favouriteCount}
                <span>/ {gallery.favouriteLimit}</span>
              </strong>
            </article>
          </section>
        )}

        <div className="client-event-toolbar">
          <div className="client-event-toolbar-actions">
            {event.selectionsLocked ? (
              <p className="client-event-submitted">Selection submitted</p>
            ) : (
              event.selectionEnabled && (
                <button
                  className="client-event-complete"
                  type="button"
                  onClick={() => {
                    setConfirmText("");
                    setConfirm(true);
                  }}
                >
                  Complete selection
                </button>
              )
            )}
            {event.downloadsEnabled && downloadStatus === "approved" && (
              <div className="gallery-actions-menu client-event-menu">
                <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen}>
                  Downloads
                </button>
                {menuOpen && (
                  <div className="gallery-actions-dropdown">
                    <button
                      type="button"
                      onClick={async () => {
                        const job = await call(`/api/client/events/${params.eventId}/downloads`, {
                          method: "POST",
                          body: JSON.stringify({}),
                        });
                        const manifest = (job.manifest as { url: string }[]) ?? [];
                        const note = typeof job.message === "string" ? job.message : "";
                        setMessage(note || `Prepared ${manifest.length} final photograph links.`);
                        for (const file of manifest.slice(0, 25)) {
                          if (file.url) window.open(file.url, "_blank");
                        }
                        setMenuOpen(false);
                        await load();
                      }}
                    >
                      Download final photographs
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          <label className="client-event-filter">
            View
            <select value={filter} onChange={(e) => setFilter(e.target.value as GalleryFilter)} aria-label="Gallery filter">
              <option value="all">All photos</option>
              <option value="favourites">Favourites</option>
              <option value="selected">Selected for album</option>
              <option value="downloads">Downloads</option>
            </select>
          </label>
        </div>

        <ClientDownloadPermissionBar
          status={downloadStatus}
          downloadsEnabled={event.downloadsEnabled}
          busy={downloadBusy}
          usage={
            event.downloadsEnabled && gallery.downloadLimit > 0
              ? `${gallery.downloadCount} / ${gallery.downloadLimit} downloads used`
              : undefined
          }
          onRequest={requestDownloadPermission}
        />
      </div>

      {message && <p className="client-event-note">{message}</p>}
      {error && <p className="client-event-alert">{error}</p>}

      {gallery.subGalleries.length > 0 && (
        <nav className="client-event-sections" aria-label="Gallery folders">
          {gallery.subGalleries.map((sub) => (
            <button
              key={sub.id}
              type="button"
              className="folder-tab"
              onClick={() => setSubGalleryId(sub.id)}
              aria-pressed={subGalleryId === sub.id}
            >
              <span>{sub.name}</span>
              {sub.date ? <small>{formatDay(sub.date)}</small> : null}
            </button>
          ))}
        </nav>
      )}

      {designUrl && (
        <section className="client-event-album">
          <p className="panel-kicker">Album proof · {gallery.album.status}</p>
          <a href={designUrl} target="_blank" rel="noreferrer">
            View album design
          </a>
          <textarea value={albumNotes} onChange={(event) => setAlbumNotes(event.target.value)} placeholder="Revision notes (optional)" />
          <div className="client-event-album-actions">
            <button
              className="panel-button-quiet"
              type="button"
              onClick={() =>
                call(`/api/client/events/${params.eventId}/album`, {
                  method: "POST",
                  body: JSON.stringify({ action: "approve", notes: albumNotes }),
                }).then(() => load())
              }
            >
              Approve album
            </button>
            <button
              className="panel-button-quiet"
              type="button"
              onClick={() =>
                call(`/api/client/events/${params.eventId}/album`, {
                  method: "POST",
                  body: JSON.stringify({ action: "revision", notes: albumNotes }),
                }).then(() => load())
              }
            >
              Request revision
            </button>
          </div>
        </section>
      )}

      <div className="client-event-photos">
        {gallery.media.length === 0 ? (
          <section className="client-event-empty">
            <h2>Your Gallery Is Being Prepared</h2>
            <p>Your photographs will appear here once the studio has completed uploading them.</p>
          </section>
        ) : filteredMedia.length === 0 ? (
          <p className="client-event-filter-empty">No photographs match this view.</p>
        ) : (
          <MediaGrid
            items={filteredMedia}
            call={call}
            compactIcons
            selectable={event.selectionEnabled && !event.selectionsLocked}
            downloads={event.downloadsEnabled && downloadStatus === "approved"}
            onFavourite={async (assetId, favourite) => {
              await call(`/api/client/events/${params.eventId}/favourite`, { method: "POST", body: JSON.stringify({ assetId, favourite }) });
              await load();
            }}
            onSelect={async (assetId, selected) => {
              if (!photos.some((item) => item.assetId === assetId)) return;
              try {
                await call(`/api/client/events/${params.eventId}/selection`, {
                  method: "POST",
                  body: JSON.stringify({ assetId, selected }),
                });
                await load();
                setError("");
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : "Could not update the selection.");
              }
            }}
          />
        )}
      </div>

      {confirm && (
        <div className="dialog">
          <div className="panel-card">
            <h2>Complete this selection?</h2>
            <p>
              Your album and favourite selections will be submitted. You will not be able to view or change this gallery unless the studio reopens it.
            </p>
            <label className="panel-span">
              Type <strong>COMPLETE SELECTION</strong> to confirm
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            </label>
            <div className="client-event-dialog-actions">
              <button
                className="panel-button"
                type="button"
                disabled={confirmText !== "COMPLETE SELECTION"}
                onClick={async () => {
                  try {
                    await call(`/api/client/events/${params.eventId}/selection`, {
                      method: "POST",
                      body: JSON.stringify({ action: "complete", confirmText }),
                    });
                    setConfirm(false);
                    setConfirmText("");
                    setLocked(true);
                    setMessage("Your selection has been submitted.");
                  } catch (reason) {
                    setError(reason instanceof Error ? reason.message : "Could not submit the selection.");
                  }
                }}
              >
                Confirm &amp; submit selection
              </button>
              <button
                className="panel-button-quiet"
                type="button"
                onClick={() => {
                  setConfirm(false);
                  setConfirmText("");
                }}
              >
                Keep editing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}