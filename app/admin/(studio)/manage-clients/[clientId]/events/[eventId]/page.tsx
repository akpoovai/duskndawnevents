"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AdminDownloadPermissionPanel } from "../../../../../../components/panel/download-permission-status";
import { ManageGalleryOverview, MANAGE_GALLERY_TABS } from "../../../../../../components/panel/manage-gallery-overview";
import { GalleryReopenStatus } from "../../../../../../components/panel/gallery-reopen-status";
import { ReopenGalleryDialog } from "../../../../../../components/panel/reopen-gallery-dialog";
import { SelectionCompletionAlert } from "../../../../../../components/panel/selection-completion-alert";
import { GalleryLimitsForm } from "../../../../../../components/panel/gallery-limits-form";
import { GalleryFolderManagement } from "../../../../../../components/panel/gallery-folder-management";
import { Uploader } from "../../../../../../components/panel/uploader";
import {
  ClientAlbumSelectionsView,
  ClientFavouritesView,
  ClientSelectionSummary,
} from "../../../../../../components/panel/client-selection-views";
import { MediaGrid, type MediaRecord } from "../../../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../../../components/panel/portal";
import "./client-gallery.css";

type Workspace = {
  event: { id: string; name: string };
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
  };
  selectedMedia: MediaRecord[];
  favouriteMedia: MediaRecord[];
};

type Tab = (typeof MANAGE_GALLERY_TABS)[number]["id"];

export default function ManageClientGalleryPage() {
  const params = useParams<{ clientId: string; eventId: string }>();
  const searchParams = useSearchParams();
  const { call, session } = usePortalContext();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [subGalleryId, setSubGalleryId] = useState("main");
  const tabParam = searchParams.get("tab");
  const initialTab: Tab =
    tabParam === "settings"
      ? "settings"
      : tabParam === "favourites"
        ? "favourites"
        : tabParam === "selections"
          ? "selections"
          : "photos";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [replaceAssetId, setReplaceAssetId] = useState<string | null>(null);
  const [favLimit, setFavLimit] = useState(50);
  const [selLimit, setSelLimit] = useState(50);
  const [folderCounts, setFolderCounts] = useState<Record<string, number>>({});
  const [ackBusy, setAckBusy] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenBusy, setReopenBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await call(`/api/admin/manage-clients/${params.clientId}/events/${params.eventId}`);
    const ws = data as unknown as Workspace;
    setWorkspace(ws);
    setFavLimit(ws.stats.favouriteLimit);
    setSelLimit(ws.stats.selectionLimit);
    const visibleFolders = ws.folders.filter((folder) => folder.id !== "main" && folder.name.trim().toLowerCase() !== "main");
    setSubGalleryId((current) => {
      if (visibleFolders.some((folder) => folder.id === current)) return current;
      return visibleFolders[0]?.id ?? ws.folders[0]?.id ?? "main";
    });
    const eventData = await call(`/api/admin/events/${params.eventId}`);
    const allMedia = (eventData.media as MediaRecord[]) ?? [];
    const counts: Record<string, number> = {};
    for (const item of allMedia) {
      if (item.status && item.status !== "completed") continue;
      const folderId = item.subGalleryId ?? "main";
      counts[folderId] = (counts[folderId] ?? 0) + 1;
    }
    setFolderCounts(counts);
    setMedia(
      allMedia
        .filter((item) => (item.subGalleryId ?? "main") === subGalleryId)
        .map((item) => ({
          assetId: item.assetId,
          filename: item.filename,
          contentType: item.contentType,
          subGalleryId: item.subGalleryId,
          selected: item.selected,
          favourite: item.favourite,
        })),
    );
  }, [call, params.clientId, params.eventId, subGalleryId]);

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

  if (!workspace) return <p className="panel-status">Loading gallery…</p>;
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

      <ManageGalleryOverview
        selectionsLocked={stats.selectionsLocked}
        downloadPermissionStatus={stats.downloadPermissionStatus}
        unseenCompletion={unseenCompletion}
        selectionCompletedAt={stats.selectionCompletedAt}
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
            onSelectFolder={setSubGalleryId}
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
            onDelete={async (assetId) => {
              setError("");
              try {
                await call(`/api/admin/events/${params.eventId}/media/${assetId}`, { method: "DELETE" });
                setMessage("Photo deleted.");
              } catch (reason) {
                const msg = reason instanceof Error ? reason.message : "";
                if (msg.includes("forced") && window.confirm(`${msg}\n\nDelete anyway?`)) {
                  await call(`/api/admin/events/${params.eventId}/media/${assetId}?force=1`, { method: "DELETE" });
                  setMessage("Photo deleted.");
                } else {
                  setError(msg || "Could not delete photo.");
                  throw reason;
                }
              }
              await load();
            }}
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
          <ClientAlbumSelectionsView stats={stats} items={workspace.selectedMedia} call={call} submitted={stats.selectionsLocked} />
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
          onFavLimit={setFavLimit}
          onSelLimit={setSelLimit}
          saving={saving}
          error={error}
          message={message}
          onSave={() => {
            setError("");
            setMessage("");
            setSaving(true);
            call(`/api/admin/manage-clients/${params.clientId}/events/${params.eventId}`, {
              method: "PATCH",
              body: JSON.stringify({ favouriteLimit: favLimit, selectionLimit: selLimit }),
            })
              .then(() => {
                setMessage("Gallery limits saved.");
                return load();
              })
              .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not save limits."))
              .finally(() => setSaving(false));
          }}
        />
        </div>
      )}
    </div>
  );
}