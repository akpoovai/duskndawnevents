"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DeleteClientDialog } from "../../../../components/panel/delete-client-dialog";
import { usePortalContext } from "../../../../components/panel/portal";

type FolderRow = {
  id: string;
  name: string;
  date: string;
  selectedCount: number;
};

type GalleryRow = {
  eventId: string;
  name: string;
  selectionLimit: number;
  favouriteLimit: number;
  selectionCount: number;
  favouriteCount: number;
  downloadPermissionStatus?: string;
  downloadRequestAt?: number | null;
  unseenSelectionCompletion?: boolean;
  selectionCompletedAt?: number | null;
  folders: FolderRow[];
};

export default function ManageClientDetailPage() {
  const params = useParams<{ clientId: string }>();
  const router = useRouter();
  const { call, session } = usePortalContext();
  const [clientName, setClientName] = useState("");
  const [galleryStatus, setGalleryStatus] = useState<"ongoing_selection" | "album_issued">("ongoing_selection");
  const [galleries, setGalleries] = useState<GalleryRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const load = useCallback(async () => {
    const data = await call(`/api/admin/manage-clients/${params.clientId}`);
    const payload = data as {
      client: { name: string; galleryStatus: "ongoing_selection" | "album_issued" };
      galleries: GalleryRow[];
    };
    setClientName(payload.client.name);
    setGalleryStatus(payload.client.galleryStatus ?? "ongoing_selection");
    setGalleries(payload.galleries ?? []);
  }, [call, params.clientId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  return (
    <>
      <nav className="panel-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/admin">Admin</Link>
        <span>/</span>
        <Link href="/admin/manage-clients">Manage Clients</Link>
        <span>/</span>
        <span aria-current="page">{clientName || "Client"}</span>
      </nav>
      <header className="panel-head">
        <div>
          <h1>{clientName || "Client"}</h1>
          <label className="gallery-filter">
            Status
            <select
              value={galleryStatus}
              onChange={async (e) => {
                const next = e.target.value as "ongoing_selection" | "album_issued";
                try {
                  await call(`/api/admin/manage-clients/${params.clientId}/status`, {
                    method: "PATCH",
                    body: JSON.stringify({ galleryStatus: next }),
                  });
                  setGalleryStatus(next);
                  setMessage("Status updated.");
                } catch (reason) {
                  setError(reason instanceof Error ? reason.message : "Could not update status.");
                }
              }}
            >
              <option value="ongoing_selection">Ongoing selection</option>
              <option value="album_issued">Album issued</option>
            </select>
          </label>
        </div>
        <button type="button" className="panel-button-quiet panel-button--danger" onClick={() => setDeleteOpen(true)}>
          Delete client
        </button>
      </header>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {galleries.length === 0 && <p className="panel-status">No galleries for this client yet.</p>}
      {galleries.map((gallery) => (
        <section className="panel-section manage-client-gallery-block" key={gallery.eventId}>
          <h2 className="manage-client-gallery-title">{gallery.name}</h2>
          <div className="manage-client-gallery-tags">
            {gallery.unseenSelectionCompletion && (
              <span className="nav-badge" aria-label="Selection completed — not yet seen" />
            )}
            {gallery.downloadPermissionStatus === "pending" && (
              <span className="tag tag--pending">Download request pending</span>
            )}
          </div>
          {gallery.unseenSelectionCompletion && gallery.selectionCompletedAt ? (
            <p className="panel-kicker panel-kicker--alert">
              Selection completed {new Date(gallery.selectionCompletedAt).toLocaleString()} — not yet seen
            </p>
          ) : null}
          {gallery.downloadPermissionStatus === "pending" && gallery.downloadRequestAt ? (
            <p className="panel-kicker">Download requested {new Date(gallery.downloadRequestAt).toLocaleString()}</p>
          ) : null}
          <p className="panel-kicker">
            Favourites {gallery.favouriteCount ?? 0}/{gallery.favouriteLimit ?? 50} · Album{" "}
            {gallery.selectionCount ?? 0}/{gallery.selectionLimit ?? 50}
          </p>
          <div className="panel-actions manage-client-gallery-actions">
            <Link className="panel-button" href={`/admin/manage-clients/${params.clientId}/events/${gallery.eventId}`}>
              Manage gallery
            </Link>
            <Link
              className="panel-button-quiet"
              href={`/admin/manage-clients/${params.clientId}/events/${gallery.eventId}?tab=settings`}
            >
              Edit limits
            </Link>
          </div>
          <div className="folder-card-grid">
            {gallery.folders.map((folder) => (
              <Link
                className="folder-card"
                href={`/admin/manage-clients/${params.clientId}/events/${gallery.eventId}/folders/${folder.id}`}
                key={folder.id}
              >
                <h3>{folder.name}</h3>
                <p className="panel-kicker">{folder.date || "—"}</p>
                <p>{folder.selectedCount} selected</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {deleteOpen && (
        <DeleteClientDialog
          clientName={clientName}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={async (payload) => {
            const result = await call(`/api/admin/clients/${params.clientId}/permanent`, {
              method: "DELETE",
              body: JSON.stringify(payload),
            });
            if (result.partial || result.success === false) {
              throw new Error(String(result.message ?? "Deletion finished with errors. Review deletion logs and retry if needed."));
            }
            setDeleteOpen(false);
            router.replace("/admin/manage-clients");
          }}
        />
      )}
    </>
  );
}