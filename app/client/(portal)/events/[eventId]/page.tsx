"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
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
    selectionsLocked: boolean;
    selectionDeadline: string;
  };
  media: MediaRecord[];
  selectedCount: number;
  remaining: number;
};

export default function ClientGalleryPage() {
  const params = useParams<{ eventId: string }>();
  const { call, session } = usePortalContext();
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    const data = await call(`/api/client/events/${params.eventId}`);
    setGallery(data as unknown as Gallery);
  }, [call, params.eventId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  if (!gallery) return <p className={error ? "panel-error" : "panel-status"}>{error || "Loading your photographs…"}</p>;
  const { event, media } = gallery;
  const photos = media.filter((item) => item.contentType.startsWith("image/"));

  return (
    <>
      <p className="panel-kicker">{event.date}{event.location ? ` · ${event.location}` : ""}</p>
      <h1>{event.name}</h1>
      <div className="selection-bar">
        <span>Limit {event.selectionLimit}</span>
        <strong>Selected {gallery.selectedCount}</strong>
        <span>Remaining {gallery.remaining}</span>
        {event.selectionDeadline && <span>Deadline {event.selectionDeadline}</span>}
        {event.selectionsLocked ? <span>Selection submitted</span> : event.selectionEnabled && <button className="panel-button" onClick={() => setConfirm(true)}>Complete selection</button>}
      </div>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {media.length === 0 && <p className="panel-status">Your gallery is not ready yet.</p>}
      <MediaGrid
        items={media}
        call={call}
        selectable={event.selectionEnabled && !event.selectionsLocked}
        downloads={event.downloadsEnabled}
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
            <p>{gallery.selectedCount} of {event.selectionLimit} photographs will be submitted. You will not be able to change them unless the studio unlocks the selection.</p>
            <button
              className="panel-button"
              onClick={async () => {
                try {
                  await call(`/api/client/events/${params.eventId}/selection`, { method: "POST", body: JSON.stringify({ action: "complete" }) });
                  setConfirm(false);
                  setMessage("Your selection has been submitted.");
                  await load();
                } catch (reason) {
                  setError(reason instanceof Error ? reason.message : "Could not submit the selection.");
                }
              }}
            >
              Submit selection
            </button>
            <button className="panel-button-quiet" onClick={() => setConfirm(false)}>Keep editing</button>
          </div>
        </div>
      )}
    </>
  );
}
