"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DeleteClientDialog } from "../../../../components/panel/delete-client-dialog";
import { DeleteGalleryDialog } from "../../../../components/panel/delete-gallery-dialog";
import { usePortalContext } from "../../../../components/panel/portal";
import "./client-detail.css";

type FolderRow = {
  id: string;
  name: string;
  date: string;
  selectedCount: number;
};

type GalleryStatus = "ongoing_selection" | "album_issued";

type GalleryRow = {
  eventId: string;
  name: string;
  date: string;
  selectionLimit: number;
  favouriteLimit: number;
  selectionCount: number;
  favouriteCount: number;
  selectionEnabled?: boolean;
  selectionsLocked?: boolean;
  selectionCompletedAt?: number | null;
  downloadPermissionStatus?: string;
  downloadRequestAt?: number | null;
  unseenSelectionCompletion?: boolean;
  folders: FolderRow[];
};

type ClientRecord = {
  name: string;
  email: string;
  phone: string;
  createdAt: number;
  galleryStatus: GalleryStatus;
};

const STATUS_LABEL: Record<GalleryStatus, string> = {
  ongoing_selection: "Ongoing selection",
  album_issued: "Album issued",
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

function formatCreated(value: number) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function selectionStatus(gallery: GalleryRow) {
  if (gallery.unseenSelectionCompletion) return { label: "To review", tone: "review" };
  if (gallery.selectionsLocked || gallery.selectionCompletedAt) return { label: "Selection completed", tone: "completed" };
  if (gallery.selectionEnabled === false) return { label: "Selection closed", tone: "closed" };
  return { label: "Selection open", tone: "open" };
}

function downloadLabel(status?: string) {
  if (status === "pending") return "Download request";
  if (status === "approved") return "Downloads approved";
  if (status === "rejected") return "Downloads declined";
  return "";
}

export default function ManageClientDetailPage() {
  const params = useParams<{ clientId: string }>();
  const router = useRouter();
  const { call, session } = usePortalContext();
  const [client, setClient] = useState<ClientRecord | null>(null);
  const [galleries, setGalleries] = useState<GalleryRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [galleryDelete, setGalleryDelete] = useState<GalleryRow | null>(null);
  const [galleryDeleteBusy, setGalleryDeleteBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const data = await call(`/api/admin/manage-clients/${params.clientId}`);
    const payload = data as { client: ClientRecord; galleries: GalleryRow[] };
    setClient({
      name: payload.client.name ?? "",
      email: payload.client.email ?? "",
      phone: payload.client.phone ?? "",
      createdAt: Number(payload.client.createdAt ?? 0),
      galleryStatus: payload.client.galleryStatus === "album_issued" ? "album_issued" : "ongoing_selection",
    });
    setGalleries(payload.galleries ?? []);
  }, [call, params.clientId]);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load this client."))
      .finally(() => setLoading(false));
  }, [session, load]);

  const overview = useMemo(() => {
    return {
      galleries: galleries.length,
      selected: galleries.reduce((sum, gallery) => sum + Number(gallery.selectionCount ?? 0), 0),
      limit: galleries.reduce((sum, gallery) => sum + Number(gallery.selectionLimit ?? 0), 0),
      completed: galleries.filter((gallery) => gallery.selectionsLocked || gallery.selectionCompletedAt).length,
    };
  }, [galleries]);

  const clientName = client?.name ?? "";
  const createdLabel = formatCreated(client?.createdAt ?? 0);
  const galleryStatus = client?.galleryStatus ?? "ongoing_selection";

  return (
    <div className="client-detail">
      <nav className="panel-breadcrumbs client-detail-crumbs" aria-label="Breadcrumb">
        <Link href="/admin">Admin</Link>
        <span aria-hidden="true">/</span>
        <Link href="/admin/manage-clients">Manage Clients</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{clientName || "Client"}</span>
      </nav>

      <header className="client-detail-header">
        <div>
          <h1>{clientName || "Client"}</h1>
          {client ? (
            <ul className="client-detail-meta">
              {client.email ? <li>{client.email}</li> : null}
              {client.phone ? <li>{client.phone}</li> : null}
              {createdLabel ? <li>Client since {createdLabel}</li> : null}
            </ul>
          ) : null}
        </div>
        <div className="client-detail-tools">
          <label className={`client-detail-status client-detail-status--${galleryStatus === "album_issued" ? "issued" : "ongoing"}`}>
            Client status
            <select
              value={galleryStatus}
              disabled={!client}
              onChange={async (event) => {
                const next = event.target.value as GalleryStatus;
                try {
                  await call(`/api/admin/manage-clients/${params.clientId}/status`, {
                    method: "PATCH",
                    body: JSON.stringify({ galleryStatus: next }),
                  });
                  setClient((current) => (current ? { ...current, galleryStatus: next } : current));
                  setMessage("Status updated.");
                  setError("");
                } catch (reason) {
                  setError(reason instanceof Error ? reason.message : "Could not update status.");
                }
              }}
            >
              <option value="ongoing_selection">Ongoing selection</option>
              <option value="album_issued">Album issued</option>
            </select>
          </label>
          {session?.role === "owner" ? (
            <button className="client-detail-delete" type="button" disabled={!clientName} onClick={() => setDeleteOpen(true)}>
              Delete client
            </button>
          ) : null}
        </div>
      </header>

      {message ? <p className="client-detail-note">{message}</p> : null}
      {error ? <p className="client-detail-alert" role="alert">{error}</p> : null}

      {loading ? (
        <div className="client-detail-skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : (
        <>
          <section className="client-detail-overview" aria-label="Client overview">
            <p className="client-detail-kicker">Overview</p>
            <div className="client-detail-summary">
              <article>
                <span>Galleries</span>
                <strong>{overview.galleries}</strong>
              </article>
              <article>
                <span>Selected photos</span>
                <strong>{overview.selected}</strong>
              </article>
              <article>
                <span>Selection limit</span>
                <strong>{overview.limit}</strong>
              </article>
              <article>
                <span>Completed selections</span>
                <strong>{overview.completed}</strong>
              </article>
            </div>
          </section>

          <section className="client-detail-galleries" aria-labelledby="client-galleries-title">
            <h2 id="client-galleries-title">Client galleries</h2>
            {galleries.length === 0 ? (
              <div className="client-detail-empty">
                <h3>No galleries yet</h3>
                <p>Galleries created for this client will appear here.</p>
              </div>
            ) : (
              <div className="client-detail-grid">
                {galleries.map((gallery) => {
                  const status = selectionStatus(gallery);
                  const downloads = downloadLabel(gallery.downloadPermissionStatus);
                  const eventDate = formatDay(gallery.date);
                  return (
                    <article className="client-detail-card" key={gallery.eventId}>
                      {session?.role === "owner" || session?.role === "staff" ? (
                        <button
                          type="button"
                          className="client-detail-gallery-trash"
                          aria-label={`Permanently delete gallery ${gallery.name}`}
                          disabled={galleryDeleteBusy}
                          onClick={() => setGalleryDelete(gallery)}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                            <path d="M4 7h16" />
                            <path d="M9 7V5h6v2" />
                            <path d="M6 7l1 14h10l1-14" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                          </svg>
                        </button>
                      ) : null}
                      <h3>{gallery.name}</h3>
                      {eventDate ? <p className="client-detail-date">{eventDate}</p> : null}
                      <p className="client-detail-count">
                        <strong>{gallery.selectionCount ?? 0}</strong>
                        <span>/ {gallery.selectionLimit ?? 0} selected</span>
                      </p>
                      <p className="client-detail-favourites">
                        Favourites {gallery.favouriteCount ?? 0} / {gallery.favouriteLimit ?? 0}
                      </p>
                      <div className="client-detail-badges">
                        <span className={`client-detail-badge client-detail-badge--${status.tone}`}>{status.label}</span>
                        {downloads ? (
                          <span className={`client-detail-badge client-detail-badge--download client-detail-badge--${gallery.downloadPermissionStatus}`}>
                            {downloads}
                          </span>
                        ) : null}
                      </div>
                      {gallery.unseenSelectionCompletion && gallery.selectionCompletedAt ? (
                        <p className="client-detail-flag">
                          Selection completed {new Date(gallery.selectionCompletedAt).toLocaleString()} — not yet seen
                        </p>
                      ) : null}
                      {gallery.downloadPermissionStatus === "pending" && gallery.downloadRequestAt ? (
                        <p className="client-detail-flag">Download requested {new Date(gallery.downloadRequestAt).toLocaleString()}</p>
                      ) : null}
                      <div className="client-detail-actions">
                        <Link className="client-detail-primary" href={`/admin/manage-clients/${params.clientId}/events/${gallery.eventId}`}>
                          Manage gallery
                        </Link>
                        <Link
                          className="client-detail-secondary"
                          href={`/admin/manage-clients/${params.clientId}/events/${gallery.eventId}?tab=settings`}
                        >
                          Edit limits
                        </Link>
                      </div>
                      {gallery.folders.filter((folder) => folder.id !== "main" && folder.name.trim().toLowerCase() !== "main").length > 0 ? (
                        <div className="client-detail-folders">
                          <p>Folders</p>
                          <ul>
                            {gallery.folders
                              .filter((folder) => folder.id !== "main" && folder.name.trim().toLowerCase() !== "main")
                              .map((folder) => (
                              <li key={folder.id}>
                                <Link href={`/admin/manage-clients/${params.clientId}/events/${gallery.eventId}/folders/${folder.id}`}>
                                  <span>{folder.name}</span>
                                  <small>
                                    {formatDay(folder.date) || "No date"} · {folder.selectedCount} selected
                                  </small>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {galleryDelete ? (
        <DeleteGalleryDialog
          galleryName={galleryDelete.name}
          onCancel={() => {
            if (!galleryDeleteBusy) setGalleryDelete(null);
          }}
          onConfirm={async () => {
            setGalleryDeleteBusy(true);
            try {
              const result = await call(`/api/admin/events/${galleryDelete.eventId}`, { method: "DELETE" });
              setGalleryDelete(null);
              const note = String((result as { message?: string }).message ?? "");
              setMessage(note || "Gallery permanently deleted.");
              setError("");
              await load();
            } finally {
              setGalleryDeleteBusy(false);
            }
          }}
        />
      ) : null}

      {session?.role === "owner" && deleteOpen && (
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
    </div>
  );
}
