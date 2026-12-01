"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { GalleryLockedScreen } from "../../../../components/panel/gallery-locked-screen";
import { ClientDownloadPermissionBar } from "../../../../components/panel/download-permission-status";
import { MediaGrid, type MediaRecord } from "../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../components/panel/portal";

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
};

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
        return;
      }
      throw reason;
    }
    const albumData = await call(`/api/client/events/${params.eventId}/album`);
    setDesignUrl(albumData.designUrl ? String(albumData.designUrl) : null);
  }, [call, params.eventId, subGalleryId]);

  useEffect(() => {
    if (!session || locked) return;
    call(`/api/client/events/${params.eventId}`)
      .then((data) => {
        const subs = (data as { subGalleries?: { id: string }[] }).subGalleries ?? [];
        if (subs[0] && !subGalleryId) setSubGalleryId(subs[0].id);
      })
      .catch((reason) => {
        const msg = reason instanceof Error ? reason.message : "";
        if (!msg.toLowerCase().includes("locked")) setError(msg);
      });
  }, [session, call, params.eventId, subGalleryId, locked]);

  useEffect(() => {
    if (!session || !subGalleryId) return;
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
    return <GalleryLockedScreen eventName={lockedMeta.name} completedAt={lockedMeta.completedAt} />;
  }
  if (!gallery) return <p className={error ? "panel-error" : "panel-status"}>{error || "Loading your photographs…"}</p>;
  const { event } = gallery;
  const photos = gallery.media.filter((item) => item.contentType.startsWith("image/"));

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
    <>
      <h1>{event.name}</h1>
      <div className="selection-bar selection-bar--compact">
        {event.selectionEnabled && (
          <>
            <span>Album {gallery.selectedCount}/{event.selectionLimit}</span>
            <span>Remaining {gallery.remaining}</span>
            <span>
              Favourites {(gallery as Gallery & { favouriteCount?: number }).favouriteCount ?? 0}/
              {(gallery as Gallery & { favouriteLimit?: number }).favouriteLimit ?? event.selectionLimit}
            </span>
          </>
        )}
        {event.downloadsEnabled && gallery.downloadLimit > 0 && (
          <span>
            Downloads {gallery.downloadCount}/{gallery.downloadLimit}
          </span>
        )}
        {event.selectionsLocked ? (
          <span>Submitted</span>
        ) : (
          event.selectionEnabled && (
            <button className="panel-button-quiet" type="button" onClick={() => setConfirm(true)}>
              Complete selection
            </button>
          )
        )}
        <label className="gallery-filter">
          View
          <select value={filter} onChange={(e) => setFilter(e.target.value as GalleryFilter)} aria-label="Gallery filter">
            <option value="all">All photos</option>
            <option value="favourites">Favourites</option>
            <option value="selected">Selected for album</option>
            <option value="downloads">Downloads</option>
          </select>
        </label>
        {event.downloadsEnabled && (
          <div className="gallery-actions-menu">
            <button type="button" className="panel-button-quiet" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen}>
              Downloads ▾
            </button>
            {menuOpen && (
              <div className="gallery-actions-dropdown">
                <button
                  type="button"
                  className="panel-button-quiet"
                  onClick={async () => {
                    const job = await call(`/api/client/events/${params.eventId}/downloads`, {
                      method: "POST",
                      body: JSON.stringify({ type: "selected" }),
                    });
                    const manifest = (job.manifest as { url: string }[]) ?? [];
                    for (const file of manifest.slice(0, 25)) window.open(file.url, "_blank");
                    setMessage(`Prepared ${manifest.length} selected file links.`);
                    setMenuOpen(false);
                    await load();
                  }}
                >
                  Download selected
                </button>
                {event.allowGalleryZip && (
                  <button
                    type="button"
                    className="panel-button-quiet"
                    onClick={async () => {
                      const job = await call(`/api/client/events/${params.eventId}/downloads`, {
                        method: "POST",
                        body: JSON.stringify({ type: "gallery" }),
                      });
                      const manifest = (job.manifest as { url: string }[]) ?? [];
                      setMessage(`Gallery manifest ready (${manifest.length} files).`);
                      setMenuOpen(false);
                      await load();
                    }}
                  >
                    Full gallery manifest
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <ClientDownloadPermissionBar
        status={downloadStatus}
        downloadsEnabled={event.downloadsEnabled}
        busy={downloadBusy}
        onRequest={requestDownloadPermission}
      />
      <nav className="folder-nav folder-nav--tabs" aria-label="Gallery folders">
        {gallery.subGalleries.map((sub) => (
          <button
            key={sub.id}
            type="button"
            className="folder-tab"
            onClick={() => setSubGalleryId(sub.id)}
            aria-pressed={subGalleryId === sub.id}
          >
            <span>{sub.name}</span>
            {sub.date ? <small>{sub.date}</small> : null}
          </button>
        ))}
      </nav>
      {designUrl && (
        <section className="panel-section">
          <p className="panel-kicker">Album proof · {gallery.album.status}</p>
          <a href={designUrl} target="_blank" rel="noreferrer">
            View album design
          </a>
          <textarea value={albumNotes} onChange={(event) => setAlbumNotes(event.target.value)} placeholder="Revision notes (optional)" />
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
        </section>
      )}
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {gallery.media.length === 0 && <p className="panel-status">Your gallery is not ready yet.</p>}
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
            <button className="panel-button-quiet" type="button" onClick={() => setConfirm(false)}>
              Keep editing
            </button>
          </div>
        </div>
      )}
    </>
  );
}