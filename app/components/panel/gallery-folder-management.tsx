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
  const [menuFolderId, setMenuFolderId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<GalleryFolder | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameDate, setRenameDate] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<GalleryFolder | null>(null);

  const sortedFolders = useMemo(
    () => [...folders].sort((a, b) => a.name.localeCompare(b.name)),
    [folders],
  );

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
        const fallback = folders.find((f) => f.id !== deleteTarget.id)?.id ?? "main";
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
    <section className="panel-section gallery-folders" aria-label="Gallery folders">
      <p className="panel-kicker">Folders</p>
      <div className="panel-form panel-form--inline">
        <label>
          New folder name
          <input
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Haldi, Wedding…"
            disabled={busy}
          />
        </label>
        <label>
          Event date
          <input type="date" value={folderDate} onChange={(e) => setFolderDate(e.target.value)} disabled={busy} />
        </label>
        <button type="button" className="panel-button" disabled={busy} onClick={() => void createFolder()}>
          Add folder
        </button>
      </div>

      <nav className="folder-nav folder-nav--tabs" aria-label="Select folder">
        {sortedFolders.map((folder) => {
          const count = folderCounts[folder.id] ?? 0;
          const active = selectedFolderId === folder.id;
          return (
            <div key={folder.id} className={`folder-tab-wrap${active ? " is-active" : ""}`}>
              <button
                type="button"
                className="folder-tab"
                aria-pressed={active}
                onClick={() => onSelectFolder(folder.id)}
              >
                <span>{folder.name}</span>
                {folder.date ? <small>{folder.date}</small> : null}
                <small>{count} photo{count === 1 ? "" : "s"}</small>
              </button>
              <button
                type="button"
                className="folder-tab-menu"
                aria-label={`Manage ${folder.name}`}
                aria-expanded={menuFolderId === folder.id}
                onClick={() => setMenuFolderId((current) => (current === folder.id ? null : folder.id))}
              >
                ⋯
              </button>
              {menuFolderId === folder.id && (
                <div role="menu" className="folder-tab-dropdown">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuFolderId(null);
                      setRenameTarget(folder);
                      setRenameName(folder.name);
                      setRenameDate(folder.date);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="is-danger"
                    disabled={folder.id === "main"}
                    title={folder.id === "main" ? "The main folder cannot be deleted" : undefined}
                    onClick={() => {
                      setMenuFolderId(null);
                      setDeleteTarget(folder);
                    }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </nav>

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