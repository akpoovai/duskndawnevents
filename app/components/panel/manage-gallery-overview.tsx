import { downloadStatusLabel } from "./download-permission-status";

type Props = {
  selectionsLocked: boolean;
  downloadPermissionStatus: string;
  unseenCompletion: boolean;
  selectionCompletedAt: number | null;
};

export function ManageGalleryOverview({
  selectionsLocked,
  downloadPermissionStatus,
  unseenCompletion,
  selectionCompletedAt,
}: Props) {
  const downloadLabel = downloadStatusLabel(downloadPermissionStatus);

  return (
    <section className="manage-gallery-overview" aria-label="Gallery status">
      <div className="status-pill-row">
        <span className={`status-pill status-pill--${selectionsLocked ? "locked" : "open"}`}>
          Client access: {selectionsLocked ? "Locked" : "Open"}
        </span>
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
      <p className="panel-kicker panel-kicker--muted manage-gallery-overview-hint">
        Admin uploads and folder changes are studio-only. The client sees updates only when the gallery is open, or after you
        reopen a locked gallery.
      </p>
    </section>
  );
}

export const MANAGE_GALLERY_TABS = [
  { id: "photos" as const, label: "Photos" },
  { id: "favourites" as const, label: "Favourites" },
  { id: "selections" as const, label: "Album picks" },
  { id: "settings" as const, label: "Limits" },
];