"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { EventBreadcrumbs } from "../../../../components/panel/event-breadcrumbs";
import { MediaGrid, type MediaRecord } from "../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../components/panel/portal";
import { Uploader } from "../../../../components/panel/uploader";

type StudioEvent = {
  id: string;
  clientId: string;
  clientName: string;
  name: string;
  date: string;
  location: string;
  contactPhone: string;
};

type SubGallery = { id: string; name: string };

export default function EventDetailPage() {
  const params = useParams<{ eventId: string }>();
  const { call, session } = usePortalContext();
  const [event, setEvent] = useState<StudioEvent | null>(null);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [subGalleries, setSubGalleries] = useState<SubGallery[]>([]);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [pickUploadFolder, setPickUploadFolder] = useState(false);
  const [newFolder, setNewFolder] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const detail = await call(`/api/admin/events/${params.eventId}`);
    setEvent(detail.event as StudioEvent);
    setMedia((detail.media as MediaRecord[]) ?? []);
    setSubGalleries((detail.subGalleries as SubGallery[]) ?? []);
  }, [call, params.eventId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of media) {
      const id = item.subGalleryId ?? "main";
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [media]);

  const openFolder = subGalleries.find((folder) => folder.id === openFolderId);
  const folderMedia = useMemo(
    () => (openFolderId ? media.filter((item) => (item.subGalleryId ?? "main") === openFolderId) : []),
    [media, openFolderId],
  );

  async function createFolder() {
    if (!newFolder.trim()) return;
    await call(`/api/admin/events/${params.eventId}/sub-galleries`, {
      method: "POST",
      body: JSON.stringify({ name: newFolder.trim() }),
    });
    setNewFolder("");
    setMessage("Folder created.");
    await load();
  }

  function openFolderView(folderId: string) {
    setOpenFolderId(folderId);
    setPickUploadFolder(false);
    setMessage("");
  }

  function backToOverview() {
    setOpenFolderId(null);
    setPickUploadFolder(false);
  }

  if (!event) return <p className={error ? "panel-error studio-legacy" : "panel-status studio-legacy"}>{error || "Loading event…"}</p>;

  if (openFolderId && openFolder) {
    return (
      <div className="studio-legacy">
        <EventBreadcrumbs clientName={event.clientName} eventName={event.name} eventId={event.id} folderName={openFolder.name} />
        <header className="panel-head">
          <div>
            <p className="panel-kicker">{event.clientName} · {event.date}</p>
            <h1>{openFolder.name}</h1>
          </div>
          <button type="button" className="panel-button-quiet" onClick={backToOverview}>← All folders</button>
        </header>
        {message && <p className="panel-success">{message}</p>}
        {error && <p className="panel-error">{error}</p>}
        <section className="panel-section">
          <p className="panel-kicker">Upload photos &amp; videos</p>
          <p className="panel-status">{folderCounts[openFolderId] ?? 0} files in this folder. Uploads appear in the client portal immediately.</p>
          <Uploader
            eventId={event.id}
            call={call}
            subGalleryId={openFolderId}
            onUploaded={() => load().catch(() => undefined)}
          />
        </section>
        <h2>Gallery</h2>
        {folderMedia.length === 0 && <p className="panel-status">No media in this folder yet. Use the uploader above.</p>}
        <MediaGrid
          items={folderMedia}
          call={call}
          studioGallery
          subGalleries={subGalleries}
          onMove={async (assetId, subGalleryId) => {
            await call(`/api/admin/events/${event.id}/media/${assetId}`, { method: "PATCH", body: JSON.stringify({ subGalleryId }) });
            await load();
          }}
          onDelete={
            session?.role === "owner"
              ? async (assetId) => {
                  await call(`/api/admin/events/${event.id}/media/${assetId}`, { method: "DELETE" });
                  await load();
                }
              : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="studio-legacy">
      <EventBreadcrumbs clientName={event.clientName} eventName={event.name} eventId={event.id} />
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Event</p>
          <h1>{event.name}</h1>
        </div>
        <Link className="panel-button-quiet" href={`/admin/events/${event.id}/settings`}>Advanced settings</Link>
      </header>

      <section className="panel-section event-summary">
        <dl className="event-summary-grid">
          <div><dt>Client</dt><dd>{event.clientName}</dd></div>
          <div><dt>Phone</dt><dd>{event.contactPhone || "—"}</dd></div>
          <div><dt>Date</dt><dd>{event.date}</dd></div>
          <div><dt>Location</dt><dd>{event.location || "—"}</dd></div>
        </dl>
      </section>

      <section className="panel-section">
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <div>
            <p className="panel-kicker">Event folders</p>
            <h2>Galleries</h2>
          </div>
          <button type="button" className="panel-button-quiet" onClick={() => setPickUploadFolder(true)}>Upload photos</button>
        </div>
        <form
          className="panel-form"
          onSubmit={(e) => {
            e.preventDefault();
            createFolder().catch((reason) => setError(reason.message));
          }}
        >
          <label className="panel-span">Folder name<input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Haldi, Reception, Videos…" /></label>
          <button className="panel-button" type="submit">Add folder</button>
        </form>
        <div className="folder-card-grid">
          {subGalleries.map((folder) => (
            <article className="folder-card" key={folder.id}>
              <h3>{folder.name}</h3>
              <p>{folderCounts[folder.id] ?? 0} items</p>
              <div className="folder-card-actions">
                <button type="button" className="panel-button" onClick={() => openFolderView(folder.id)}>Open folder</button>
                <button type="button" className="panel-button-quiet" onClick={() => openFolderView(folder.id)}>Upload photos</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}

      {pickUploadFolder && (
        <div className="dialog">
          <div className="panel-card">
            <h2>Choose a folder</h2>
            <p>Select where to upload photos and videos.</p>
            <div className="panel-list">
              {subGalleries.map((folder) => (
                <button key={folder.id} type="button" className="panel-button-quiet" onClick={() => openFolderView(folder.id)}>
                  {folder.name}
                </button>
              ))}
            </div>
            <button type="button" className="panel-button-quiet" onClick={() => setPickUploadFolder(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}