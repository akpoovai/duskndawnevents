"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AdminDownloadPermissionPanel } from "../../../../../../components/panel/download-permission-status";
import { GalleryExpiryStatusPill } from "../../../../../../components/panel/gallery-expiry-status";
import { ManageGalleryOverview, MANAGE_GALLERY_TABS } from "../../../../../../components/panel/manage-gallery-overview";
import { GalleryReopenStatus } from "../../../../../../components/panel/gallery-reopen-status";
import { ReopenGalleryDialog } from "../../../../../../components/panel/reopen-gallery-dialog";
import { SelectionCompletionAlert } from "../../../../../../components/panel/selection-completion-alert";
import { GalleryLimitsForm } from "../../../../../../components/panel/gallery-limits-form";
import { StaffAssignment } from "../../../../../../components/panel/staff-assignment";
import { GalleryFolderManagement } from "../../../../../../components/panel/gallery-folder-management";
import { Uploader } from "../../../../../../components/panel/uploader";
import {
  ClientAlbumSelectionsView,
  ClientFavouritesView,
  ClientSelectionSummary,
} from "../../../../../../components/panel/client-selection-views";
import { MediaGrid, type MediaRecord } from "../../../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../../../components/panel/portal";
import { createPhotosUploadNotifier } from "../../../../../../lib/studio/debounced-photos-notify";
import { applyLoadedFolderMedia, folderSelectionState, mediaForFolder, resolveSelectedFolder } from "../../../../../../lib/studio/view-state";
import "./client-gallery.css";

type Workspace = {
  event: { id: string; name: string; archived?: boolean };
  clientName: string;
  folders: { id: string; name: string; date: string }[];
  stats: {
    photoCount: number;
    favouriteCount: number;
    favouriteLimit: number;
    favouriteRemaining: number;
    selectionCount: number;
    selectionLimit: number;
    selectionRemaining: number;
    selectionsLocked: boolean;
    selectionCompletedAt: number | null;
    downloadPermissionStatus: string;
    downloadRequestAt: number | null;
    downloadResolvedAt: number | null;
    selectionCompletionAckAt: number | null;
    galleryReopenedAt: number | null;
    galleryReopenReason: string;
    galleryReopenedBy: string | null;
    galleryReadyAt: number | null;
    mediaCount: number;
    galleryExpiryDate: string;
  };
  selectedMedia: MediaRecord[];
  favouriteMedia: MediaRecord[];
};

type Tab = (typeof MANAGE_GALLERY_TABS)[number]["id"];

type FinalPhotograph = {
  assetId: string;
  filename: string;
  fileType: string;
  state: "current" | "needs_review";
  deliverable: boolean;
  needsReview: boolean;
};

type FinalList = {
  count: number;
  readyCount: number;
  reviewCount: number;
  photographs: FinalPhotograph[];
};

type StaffAssignmentState = {
  assigned: { uid: string; name: string; email: string; role: "staff" | "owner"; membershipRole: "editor" | "owner" }[];
  available: { uid: string; name: string; email: string; role: "staff" | "owner" }[];
};

export default function ManageClientGalleryPage() {
  const params = useParams<{ clientId: string; eventId: string }>();
  const searchParams = useSearchParams();
  const { call, session, user } = usePortalContext();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [subGalleryId, setSubGalleryId] = useState("main");
  const tabParam = searchParams.get("tab");
  const initialTab: Tab =
    tabParam === "settings"
      ? "settings"
      : tabParam === "favourites"
        ? "favourites"
        :     tabParam === "selections"
      ? "selections"
      : tabParam === "finals"
        ? "finals"
        : "photos";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [replaceAssetId, setReplaceAssetId] = useState<string | null>(null);
  const [favLimit, setFavLimit] = useState(50);
  const [selLimit, setSelLimit] = useState(50);
  const [galleryExpiry, setGalleryExpiry] = useState("");
  const [folderCounts, setFolderCounts] = useState<Record<string, number>>({});
  const [ackBusy, setAckBusy] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenBusy, setReopenBusy] = useState(false);
  const [finals, setFinals] = useState<FinalList>({ count: 0, readyCount: 0, reviewCount: 0, photographs: [] });
  const [finalBusy, setFinalBusy] = useState("");
  const [staffAssignment, setStaffAssignment] = useState<StaffAssignmentState | null>(null);
  const [markReadyBusy, setMarkReadyBusy] = useState(false);
  const selectedFolderRef = useRef(subGalleryId);
  const loadSeq = useRef(0);
  const photosNotifyRef = useRef<(() => void) | null>(null);
  selectedFolderRef.current = subGalleryId;

  useEffect(() => {
    photosNotifyRef.current = createPhotosUploadNotifier(call, params.eventId);
  }, [call, params.eventId]);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const data = await call(`/api/admin/manage-clients/${params.clientId}/events/${params.eventId}`);
    if (seq !== loadSeq.current) return;
    const ws = data as unknown as Workspace;
    setWorkspace(ws);
    setFavLimit(ws.stats.favouriteLimit);
    setSelLimit(ws.stats.selectionLimit);
    setGalleryExpiry(ws.stats.galleryExpiryDate ?? "");
    const resolved = resolveSelectedFolder(selectedFolderRef.current, ws.folders);
    if (resolved !== selectedFolderRef.current) {
      selectedFolderRef.current = resolved;
      setSubGalleryId(resolved);
    }
    const requestedFolderId = selectedFolderRef.current;
    const [eventData, finalData, staffData] = await Promise.all([
      call(`/api/admin/events/${params.eventId}`),
      call(`/api/admin/events/${params.eventId}/final-photographs`),
      session?.role === "owner"
        ? call(`/api/admin/events/${params.eventId}/members`)
        : Promise.resolve(null),
    ]);
    if (seq !== loadSeq.current) return;
    setFinals(finalData as unknown as FinalList);
    setStaffAssignment(
      staffData
        ? {
            assigned: (staffData.assigned as StaffAssignmentState["assigned"]) ?? [],
            available: (staffData.available as StaffAssignmentState["available"]) ?? [],
          }
        : null,
    );
    const allMedia = (eventData.media as MediaRecord[]) ?? [];
    const counts: Record<string, number> = {};
    for (const item of allMedia) {
      if (item.status && item.status !== "completed") continue;
      const folderId = item.subGalleryId ?? "main";
      counts[folderId] = (counts[folderId] ?? 0) + 1;
    }
    setFolderCounts(counts);
    const finalById = new Map(
      ((finalData as unknown as FinalList).photographs ?? []).map((photo) => [photo.assetId, photo]),
    );
    const nextMedia = applyLoadedFolderMedia({
      requestId: seq,
      latestRequestId: loadSeq.current,
      requestedFolderId,
      selectedFolderId: selectedFolderRef.current,
      items: mediaForFolder(allMedia, selectedFolderRef.current).map((item) => {
        const finalPhoto = finalById.get(item.assetId);
        return {
          assetId: item.assetId,
          filename: item.filename,
          contentType: item.contentType,
          subGalleryId: item.subGalleryId,
          selected: item.selected,
          favourite: item.favourite,
          finalState: finalPhoto?.deliverable ? ("current" as const) : finalPhoto ? ("needs_review" as const) : undefined,
        };
      }),
    });
    if (nextMedia) setMedia(nextMedia);
  }, [call, params.clientId, params.eventId, session]);

  function selectFolder(folderId: string) {
    const next = folderSelectionState(media, folderId, selectedFolderRef.current);
    if (!next.changed) return;
    selectedFolderRef.current = next.folderId;
    setSubGalleryId(next.folderId);
    setMedia(next.items);
    load().catch((reason) => setError(reason.message));
  }

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  async function act(action: string, extra?: Record<string, unknown>) {
    setError("");
    setMessage("");
    try {
      await call(`/api/admin/manage-clients/${params.clientId}/events/${params.eventId}`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Action failed.");
      throw reason;
    }
  }

  async function setFinal(assetId: string, include: boolean) {
    if (!include && !window.confirm("Remove this photograph from the final set? The gallery file will stay.")) return;
    setFinalBusy(assetId);
    setError("");
    setMessage("");
    try {
      await call(`/api/admin/events/${params.eventId}/final-photographs/${assetId}`, { method: include ? "POST" : "DELETE" });
      setMessage(include ? "Added to final photographs." : "Removed from final photographs.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the final photographs.");
    } finally {
      setFinalBusy("");
    }
  }

  async function downloadSelectedZip() {
    if (!user) throw new Error("Sign in required.");
    setZipBusy(true);
    setError("");
    setMessage("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(
        `/api/admin/manage-clients/${params.clientId}/events/${params.eventId}/selections/export`,
        { headers: { authorization: `Bearer ${token}` }, cache: "no-store" },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Could not export selected photos.");
      }
      const blob = await response.blob();
      const dispo = response.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(dispo);
      const filename = match?.[1] ?? "selected-photos.zip";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      setMessage("Selected photos downloaded as a ZIP file.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export selected photos.");
    } finally {
      setZipBusy(false);
    }
  }

  async function resolveDownload(decision: "approve" | "reject") {
    const verb = decision === "approve" ? "approve downloads for this gallery" : "decline this download request";
    if (!window.confirm(`Are you sure you want to ${verb}?`)) return;
    setDownloadBusy(true);
    try {
      await act("download", { decision });
      setMessage(decision === "approve" ? "Download permission approved." : "Download request declined.");
    } catch {
      /* error surfaced via act */
    } finally {
      setDownloadBusy(false);
    }
  }

  const folders = useMemo(() => workspace?.folders ?? [], [workspace]);

  if (!workspace) {
    return <p className={error ? "panel-error" : "panel-status"}>{error || "Loading gallery…"}</p>;
  }
  const { stats } = workspace;
  const unseenCompletion = stats.selectionsLocked && !stats.selectionCompletionAckAt;

  const clientName = workspace.clientName?.trim() || workspace.event.name || "Client";
  const activeFolder = folders.find((folder) => folder.id === subGalleryId);
  const folderTitle =
    !activeFolder || activeFolder.id === "main" || activeFolder.name.trim().toLowerCase() === "main"
      ? "Photos"
      : activeFolder.name;

  return (
    <div className="client-gallery">
      <nav className="panel-breadcrumbs client-gallery-crumbs" aria-label="Breadcrumb">
        <Link href="/admin/manage-clients">Manage Clients</Link>
        <span>/</span>
        <Link href={`/admin/manage-clients/${params.clientId}`}>{clientName}</Link>
        <span>/</span>
        <span aria-current="page">{workspace.event.name}</span>
      </nav>

      <header className="client-gallery-header">
        <div>
          <h1>{clientName}</h1>
          {workspace.event.name && workspace.event.name !== clientName ? <p>{workspace.event.name}</p> : null}
        </div>
        <span className={stats.selectionsLocked ? "client-gallery-access is-locked" : "client-gallery-access is-open"}>
          {stats.selectionsLocked ? "Locked" : "Open"}
        </span>
      </header>

      <GalleryExpiryStatusPill galleryExpiryDate={stats.galleryExpiryDate ?? ""} />

      <ManageGalleryOverview
        selectionsLocked={stats.selectionsLocked}
        downloadPermissionStatus={stats.downloadPermissionStatus}
        unseenCompletion={unseenCompletion}
        selectionCompletedAt={stats.selectionCompletedAt}
        galleryReadyAt={stats.galleryReadyAt}
        mediaCount={stats.mediaCount ?? stats.photoCount}
        markReadyBusy={markReadyBusy}
        onMarkGalleryReady={() => {
          setMarkReadyBusy(true);
          void call(`/api/admin/events/${params.eventId}/notifications`, {
            method: "POST",
            body: JSON.stringify({ action: "gallery_ready", clientId: params.clientId }),
          })
            .then(() => {
              setMessage("Gallery marked ready. Client and admin were notified.");
              return load();
            })
            .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not mark gallery ready."))
            .finally(() => setMarkReadyBusy(false));
        }}
      />

      {unseenCompletion && (
        <SelectionCompletionAlert
          eventName={workspace.event.name}
          selectionCompletedAt={stats.selectionCompletedAt}
          selectionCount={stats.selectionCount}
          favouriteCount={stats.favouriteCount}
          busy={ackBusy}
          onAcknowledge={() => {
            setAckBusy(true);
            act("acknowledge_completion")
              .then(() => setMessage("Completion marked as seen."))
              .catch(() => undefined)
              .finally(() => setAckBusy(false));
          }}
        />
      )}

      <AdminDownloadPermissionPanel
        eventName={workspace.event.name}
        status={stats.downloadPermissionStatus}
        requestAt={stats.downloadRequestAt}
        resolvedAt={stats.downloadResolvedAt}
        busy={downloadBusy}
        canDecide={session?.role === "owner" || session?.role === "staff"}
        onApprove={() => resolveDownload("approve")}
        onReject={() => resolveDownload("reject")}
      />

      <GalleryReopenStatus
        reopenedAt={stats.galleryReopenedAt}
        reason={stats.galleryReopenReason}
        canReopen={stats.selectionsLocked}
        onReopen={() => {
          setError("");
          setMessage("");
          setReopenOpen(true);
        }}
      />

      <ClientSelectionSummary stats={stats} />

      {session?.role === "owner" && staffAssignment ? (
        <StaffAssignment
          eventId={params.eventId}
          assignment={staffAssignment}
          call={call}
          onChanged={load}
          onMessage={setMessage}
          onError={setError}
        />
      ) : null}

      <nav className="client-gallery-tabs" aria-label="Gallery sections">
        {MANAGE_GALLERY_TABS.map(({ id, label }) => (
          <button key={id} type="button" className={tab === id ? "is-active" : ""} onClick={() => setTab(id)}>
            {label}
            {id === "favourites" && unseenCompletion ? <span className="tab-dot" aria-hidden /> : null}
            {id === "selections" && unseenCompletion ? <span className="tab-dot" aria-hidden /> : null}
          </button>
        ))}
      </nav>

      <div className="manage-gallery-feedback" aria-live="polite">
        {message && <p className="panel-success">{message}</p>}
        {error && <p className="panel-error">{error}</p>}
      </div>

      {tab === "photos" && (
        <div className="client-gallery-pane">
          <GalleryFolderManagement
            eventId={params.eventId}
            folders={folders}
            folderCounts={folderCounts}
            selectedFolderId={subGalleryId}
            onSelectFolder={selectFolder}
            call={call}
            onChanged={load}
            onMessage={setMessage}
            onError={setError}
          />
          <Uploader
            eventId={params.eventId}
            subGalleryId={subGalleryId}
            call={call}
            galleryLocked={stats.selectionsLocked}
            replaceAssetId={replaceAssetId ?? undefined}
            onReplaceCancelled={() => setReplaceAssetId(null)}
            onUploaded={() => {
              if (replaceAssetId) {
                setReplaceAssetId(null);
                setMessage("Photo replaced successfully.");
              }
              photosNotifyRef.current?.();
              load().catch(() => undefined);
            }}
          />
          <section className="client-gallery-card client-gallery-photos" aria-label="Folder photos">
            <header className="client-gallery-card-head">
              <div>
                <h2>{folderTitle}</h2>
                <p>
                  {media.length} photo{media.length === 1 ? "" : "s"} in this folder
                </p>
              </div>
            </header>
            {media.length === 0 ? (
              <p className="client-gallery-empty">No photos in this folder yet. Upload photographs to add them here.</p>
            ) : (
          <MediaGrid
            items={media}
            call={call}
            downloads
            onReplace={(assetId) => {
              setError("");
              setMessage("");
              setReplaceAssetId(assetId);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onFinal={(assetId, include) => setFinal(assetId, include)}
            onDelete={
              session?.role === "owner"
                ? async (assetId) => {
                    setError("");
                    const remove = (force = false) =>
                      call(`/api/admin/events/${params.eventId}/media/${assetId}${force ? "?force=1" : ""}`, { method: "DELETE" });
                    try {
                      await remove();
                      setMessage("Photo deleted.");
                    } catch (reason) {
                      const msg = reason instanceof Error ? reason.message : "";
                      if (msg.includes("forced")) {
                        if (!window.confirm(`${msg}\n\nDelete anyway?`)) return;
                        try {
                          await remove(true);
                          setMessage("Photo deleted.");
                        } catch (forceReason) {
                          setError(forceReason instanceof Error ? forceReason.message : "Could not delete photo.");
                          return;
                        }
                      } else {
                        setError(msg || "Could not delete photo.");
                        return;
                      }
                    }
                    await load().catch((reason) => {
                      setError(reason instanceof Error ? reason.message : "Could not refresh the gallery.");
                    });
                  }
                : undefined
            }
          />
            )}
          </section>
        </div>
      )}

      {tab === "favourites" && (
        <div className="client-gallery-pane">
          <ClientFavouritesView stats={stats} items={workspace.favouriteMedia} call={call} />
        </div>
      )}

      {tab === "selections" && (
        <div className="client-gallery-pane">
          <ClientAlbumSelectionsView
            stats={stats}
            items={workspace.selectedMedia}
            call={call}
            submitted={stats.selectionsLocked}
            downloadZipBusy={zipBusy}
            onDownloadZip={downloadSelectedZip}
          />
        </div>
      )}

      {tab === "finals" && (
        <div className="client-gallery-pane">
          <section className="client-gallery-card" aria-label="Final photographs">
            <header className="client-gallery-card-head">
              <div>
                <h2>Final photographs</h2>
                <p>
                  {finals.readyCount} final photograph{finals.readyCount === 1 ? "" : "s"}
                  {finals.reviewCount > 0 ? ` · ${finals.reviewCount} need review` : ""}
                </p>
              </div>
            </header>
            {finals.photographs.length === 0 ? (
              <p className="client-gallery-empty">No final photographs yet. Include a completed gallery photograph from Photos.</p>
            ) : (
              <div className="panel-list">
                {finals.photographs.map((photo) => (
                  <article key={photo.assetId}>
                    <strong>{photo.filename}</strong>
                    <p className="panel-kicker">{photo.needsReview ? "Needs review" : "In the final set"}</p>
                    <div className="panel-actions">
                      {photo.needsReview && (
                        <button
                          type="button"
                          className="panel-button"
                          disabled={finalBusy === photo.assetId}
                          onClick={() => void setFinal(photo.assetId, true)}
                        >
                          Include in final photographs
                        </button>
                      )}
                      <button
                        type="button"
                        className="panel-button-quiet"
                        disabled={finalBusy === photo.assetId}
                        onClick={() => void setFinal(photo.assetId, false)}
                      >
                        Remove from final photographs
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <ReopenGalleryDialog
        eventName={workspace.event.name}
        open={reopenOpen}
        busy={reopenBusy}
        onCancel={() => setReopenOpen(false)}
        onConfirm={(reason) => {
          setReopenBusy(true);
          act("reopen", { reason })
            .then(() => {
              setMessage("Gallery reopened for the client.");
              setReopenOpen(false);
            })
            .catch(() => undefined)
            .finally(() => setReopenBusy(false));
        }}
      />

      {tab === "settings" && (
        <div className="client-gallery-pane">
        <GalleryLimitsForm
          stats={stats}
          favLimit={favLimit}
          selLimit={selLimit}
          galleryExpiryDate={galleryExpiry}
          onFavLimit={setFavLimit}
          onSelLimit={setSelLimit}
          onGalleryExpiryDate={setGalleryExpiry}
          saving={saving}
          error={error}
          message={message}
          onSave={() => {
            setError("");
            setMessage("");
            setSaving(true);
            call(`/api/admin/manage-clients/${params.clientId}/events/${params.eventId}`, {
              method: "PATCH",
              body: JSON.stringify({
                favouriteLimit: favLimit,
                selectionLimit: selLimit,
                galleryExpiryDate: galleryExpiry.trim(),
              }),
            })
              .then(() => {
                setMessage("Gallery settings saved.");
                return load();
              })
              .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not save settings."))
              .finally(() => setSaving(false));
          }}
        />
        </div>
      )}
    </div>
  );
}