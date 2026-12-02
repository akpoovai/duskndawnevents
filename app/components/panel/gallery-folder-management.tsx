"use client";

import { useMemo, useState } from "react";

export type GalleryFolder = {
  id: string;
  name: string;
  date: string;
};

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

type Props = {
  eventId: string;
  folders: GalleryFolder[];
  folderCounts: Record<string, number>;
  selectedFolderId: string;
  onSelectFolder: (id: string) => void;
  call: Call;
  onChanged: () => Promise<void>;
  onMessage: (text: string) => void;
  onError: (text: string) => void;
};

export function GalleryFolderManagement({
  eventId,
  folders,
  folderCounts,
  selectedFolderId,
  onSelectFolder,
  call,
  onChanged,
  onMessage,
  onError,
}: Props) {
  const [folderName, setFolderName] = useState("");
  const [folderDate, setFolderDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [renameTarget, setRenameTarget] = useState<GalleryFolder | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameDate, setRenameDate] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<GalleryFolder | null>(null);

  const sortedFolders = useMemo(
    () =>
      [...folders]
        .filter((folder) => folder.id !== "main" && folder.name.trim().toLowerCase() !== "main")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [folders],
  );

  function formatFolderDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const [year, month, day] = value.split("-").map(Number);
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, day)));
  }

  async function createFolder() {
    if (!folderName.trim()) {
      onError("Enter a folder name.");
      return;
    }
    setBusy(true);
    onError("");
    try {
      const created = await call(`/api/admin/events/${eventId}/sub-galleries`, {
        method: "POST",
        body: JSON.stringify({ name: folderName.trim(), date: folderDate || undefined }),
      });
      setFolderName("");
      setFolderDate("");
      const id = String(created.id ?? "");
      if (id) onSelectFolder(id);
      onMessage("Folder created.");
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not create folder.");
    } finally {
      setBusy(false);
    }
  }

  async function saveRename() {
    if (!renameTarget || !renameName.trim()) return;
    setBusy(true);
    onError("");
    try {
      await call(`/api/admin/events/${eventId}/sub-galleries/${renameTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: renameName.trim(), date: renameDate }),
      });
      setRenameTarget(null);
      onMessage("Folder updated.");
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not rename folder.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    onError("");
    try {
      await call(`/api/admin/events/${eventId}/sub-galleries/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      if (selectedFolderId === deleteTarget.id) {
        const fallback =
          folders.find((folder) => folder.id !== deleteTarget.id && folder.id !== "main" && folder.name.trim().toLowerCase() !== "main")?.id ??
          "main";
        onSelectFolder(fallback);
      }
      onMessage("Folder deleted.");
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not delete folder.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gallery-folders" aria-label="Gallery folders">
      <div className="client-gallery-folder-form">
        <label>
          New Folder Name
          <input
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Haldi, Wedding…"
            disabled={busy}
          />
        </label>
        <label>
          Event Date
          <input type="date" value={folderDate} onChange={(e) => setFolderDate(e.target.value)} disabled={busy} />
        </label>
        <button type="button" className="client-gallery-add" disabled={busy} onClick={() => void createFolder()}>
          Add Folder
        </button>
      </div>

      {sortedFolders.length === 0 ? (
        <p className="client-gallery-folder-empty">No folders yet.</p>
      ) : (
        <div className="client-gallery-folder-grid" role="list">
          {sortedFolders.map((folder) => {
            const count = folderCounts[folder.id] ?? 0;
            const active = selectedFolderId === folder.id;
            return (
              <article key={folder.id} className={active ? "is-active" : ""} role="listitem">
                <button type="button" className="client-gallery-folder-open" aria-pressed={active} onClick={() => onSelectFolder(folder.id)}>
                  <strong>{folder.name}</strong>
                  <span>{folder.date ? formatFolderDate(folder.date) : "No date"}</span>
                  <span>
                    {count} photo{count === 1 ? "" : "s"}
                  </span>
                </button>
                <div className="client-gallery-folder-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTarget(folder);
                      setRenameName(folder.name);
                      setRenameDate(folder.date);
                    }}
                  >
                    Rename
                  </button>
                  <button type="button" className="is-danger" onClick={() => setDeleteTarget(folder)}>
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {renameTarget && (
        <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="rename-folder-title">
          <div className="panel-card">
            <h2 id="rename-folder-title">Rename folder</h2>
            <label>
              Name
              <input value={renameName} onChange={(e) => setRenameName(e.target.value)} autoFocus />
            </label>
            <label>
              Event date
              <input type="date" value={renameDate} onChange={(e) => setRenameDate(e.target.value)} />
            </label>
            <div className="panel-actions">
              <button type="button" className="panel-button" disabled={busy} onClick={() => void saveRename()}>
                Save
              </button>
              <button type="button" className="panel-button-quiet" onClick={() => setRenameTarget(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-folder-title">
          <div className="panel-card">
            <h2 id="delete-folder-title">Delete folder?</h2>
            <p>
              <strong>{deleteTarget.name}</strong>
            </p>
            {(folderCounts[deleteTarget.id] ?? 0) > 0 ? (
              <p className="panel-error">
                This folder contains {folderCounts[deleteTarget.id]} photo(s). Move or delete those photos before deleting the
                folder. Photos and client selections are not removed automatically.
              </p>
            ) : (
              <p className="panel-status">This folder is empty. Deleting it will not affect photos in other folders.</p>
            )}
            <div className="panel-actions">
              <button
                type="button"
                className="panel-button panel-button--danger"
                disabled={busy || (folderCounts[deleteTarget.id] ?? 0) > 0}
                onClick={() => void confirmDelete()}
              >
                Delete folder
              </button>
              <button type="button" className="panel-button-quiet" onClick={() => setDeleteTarget(null)}>
                Keep folder
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}