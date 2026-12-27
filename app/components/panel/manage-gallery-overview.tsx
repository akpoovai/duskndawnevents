import { downloadStatusLabel } from "./download-permission-status";

type Props = {
  selectionsLocked: boolean;
  downloadPermissionStatus: string;
  unseenCompletion: boolean;
  selectionCompletedAt: number | null;
  galleryReadyAt: number | null;
  mediaCount: number;
  onMarkGalleryReady?: () => void;
  markReadyBusy?: boolean;
};

export function ManageGalleryOverview({
  selectionsLocked,
  downloadPermissionStatus,
  unseenCompletion,
  selectionCompletedAt,
  galleryReadyAt,
  mediaCount,
  onMarkGalleryReady,
  markReadyBusy,
}: Props) {
  const downloadLabel = downloadStatusLabel(downloadPermissionStatus);

  return (
    <section className="manage-gallery-overview" aria-label="Gallery status">
      <div className="status-pill-row">
        {downloadPermissionStatus !== "none" && (
          <span className={`status-pill status-pill--download tag--${downloadPermissionStatus}`}>
            Downloads: {downloadLabel}
          </span>
        )}
        {unseenCompletion && (
          <span className="status-pill status-pill--attention">New completion — review required</span>
        )}
        {selectionsLocked && selectionCompletedAt && !unseenCompletion && (
          <span className="status-pill status-pill--locked-quiet">
            Submitted {new Date(selectionCompletedAt).toLocaleString()}
          </span>
        )}
      </div>
      <div className="manage-gallery-overview-actions">
        {!galleryReadyAt && mediaCount > 0 && onMarkGalleryReady && (
          <button type="button" className="panel-button" disabled={markReadyBusy} onClick={() => onMarkGalleryReady()}>
            {markReadyBusy ? "Notifying…" : "Mark gallery ready for client"}
          </button>
        )}
        {galleryReadyAt && (
          <span className="status-pill status-pill--locked-quiet">
            Gallery ready · {new Date(galleryReadyAt).toLocaleString()}
          </span>
        )}
      </div>
      <p className="panel-kicker panel-kicker--muted manage-gallery-overview-hint">
        Admin uploads and folder changes are studio-only. The client sees updates only when the gallery is open, or after you
        reopen a locked gallery. New uploads automatically notify the client and admin after the upload queue settles.
      </p>
    </section>
  );
}

export const MANAGE_GALLERY_TABS = [
  { id: "photos" as const, label: "Photos" },
  { id: "favourites" as const, label: "Favourites" },
  { id: "selections" as const, label: "Album Picks" },
  { id: "finals" as const, label: "Final photographs" },
  { id: "settings" as const, label: "Limits" },
];