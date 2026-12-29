"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ClientDownloadPermissionBar } from "../../../components/panel/download-permission-status";
import { MediaGrid, type MediaRecord } from "../../../components/panel/media-grid";
import { usePortalContext } from "../../../components/panel/portal";
import "../events/[eventId]/gallery.css";

type PhotoRow = {
  assetId: string;
  filename: string;
  contentType: string;
  subGalleryId?: string;
  approval: string;
  downloadable?: boolean;
};

type GalleryBlock = {
  eventId: string;
  eventName: string;
  downloadPermissionStatus: string;
  downloadsEnabled: boolean;
  downloadRequestAt: number | null;
  photos: PhotoRow[];
  awaiting: PhotoRow[];
  approved: PhotoRow[];
  rejected: PhotoRow[];
  notRequested: PhotoRow[];
};

function toMedia(photos: PhotoRow[], downloadable = false): MediaRecord[] {
  return photos.map((photo) => ({
    assetId: photo.assetId,
    filename: photo.filename,
    contentType: photo.contentType,
    subGalleryId: photo.subGalleryId,
    downloadable: downloadable || photo.downloadable,
  }));
}

export default function ClientSelectedPhotosPage() {
  const { call, session } = usePortalContext();
  const [galleries, setGalleries] = useState<GalleryBlock[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyEvent, setBusyEvent] = useState("");

  const load = () =>
    call("/api/client/selected-photos").then((data) => {
      setGalleries((data.galleries as GalleryBlock[]) ?? []);
    });

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load selected photos."));
  }, [session]);

  async function requestDownload(eventId: string) {
    setBusyEvent(eventId);
    setError("");
    setMessage("");
    try {
      await call(`/api/client/events/${eventId}/download-request`, { method: "POST" });
      setMessage("Download request sent. We will notify you when it is reviewed.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit download request.");
    } finally {
      setBusyEvent("");
    }
  }

  return (
    <div className="client-event">
      <header className="client-event-intro">
        <h1>Selected Photos</h1>
        <p className="client-event-meta">Album selections and download approval status.</p>
      </header>
      {message && <p className="client-event-note">{message}</p>}
      {error && <p className="client-event-alert">{error}</p>}
      {galleries.length === 0 ? (
        <p className="client-event-loading">Select photographs in your gallery to see them here.</p>
      ) : (
        galleries.map((gallery) => {
          const canDownload = gallery.downloadsEnabled && gallery.downloadPermissionStatus === "approved";
          return (
            <section key={gallery.eventId} className="client-gallery-card" aria-labelledby={`gallery-${gallery.eventId}`}>
              <header className="client-gallery-card-head">
                <div>
                  <h2 id={`gallery-${gallery.eventId}`}>
                    <Link href={`/client/events/${gallery.eventId}`}>{gallery.eventName}</Link>
                  </h2>
                  <p>
                    {gallery.photos.length} selected photograph{gallery.photos.length === 1 ? "" : "s"}
                  </p>
                </div>
              </header>
              <ClientDownloadPermissionBar
                status={gallery.downloadPermissionStatus}
                downloadsEnabled={gallery.downloadsEnabled}
                busy={busyEvent === gallery.eventId}
                onRequest={() => void requestDownload(gallery.eventId)}
              />
              {gallery.notRequested.length > 0 && gallery.downloadPermissionStatus === "none" && (
                <>
                  <h3 className="panel-kicker">Selected</h3>
                  <p className="panel-status">Request download permission when you are ready for the studio to review these photographs.</p>
                  <MediaGrid items={toMedia(gallery.notRequested)} call={call} compactIcons />
                </>
              )}
              {gallery.awaiting.length > 0 && (
                <>
                  <h3 className="panel-kicker">Awaiting approval</h3>
                  <MediaGrid items={toMedia(gallery.awaiting)} call={call} compactIcons />
                </>
              )}
              {gallery.approved.length > 0 && (
                <>
                  <h3 className="panel-kicker">Approved</h3>
                  <MediaGrid items={toMedia(gallery.approved, true)} call={call} compactIcons downloads={canDownload} />
                </>
              )}
              {gallery.rejected.length > 0 && (
                <>
                  <h3 className="panel-kicker">Rejected</h3>
                  <MediaGrid items={toMedia(gallery.rejected)} call={call} compactIcons />
                </>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}