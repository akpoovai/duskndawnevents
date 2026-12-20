"use client";

import { FormEvent, useState } from "react";

export function DeleteClientDialog({
  clientName,
  onCancel,
  onConfirm,
}: {
  clientName: string;
  onCancel: () => void;
  onConfirm: (payload: { confirmName: string; recordStatus: "completed" | "album_issued" }) => Promise<void>;
}) {
  const [confirmName, setConfirmName] = useState("");
  const [recordStatus, setRecordStatus] = useState<"completed" | "album_issued">("completed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onConfirm({ confirmName, recordStatus });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Deletion failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dialog">
      <form className="panel-card panel-card--danger" onSubmit={submit}>
        <h2>Permanently delete client</h2>
        <p>This action cannot be undone. Deleting <strong>{clientName}</strong> permanently removes:</p>
        <ul>
          <li>The client login and Firebase account</li>
          <li>All events, galleries, and folders</li>
          <li>All photos and videos stored in Cloudflare R2</li>
          <li>Gallery favourites, album selections, and download records</li>
          <li>Client portal notifications and related admin alerts</li>
        </ul>
        <p>A lightweight business record is saved in Client Records and kept permanently. Payments, receipt files, activity, and client documents stay on record.</p>
        <label>
          Archive status
          <select value={recordStatus} onChange={(e) => setRecordStatus(e.target.value as "completed" | "album_issued")}>
            <option value="completed">Completed</option>
            <option value="album_issued">Album issued</option>
          </select>
        </label>
        <label>
          Type <strong>{clientName}</strong> to confirm
          <input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" required />
        </label>
        {busy && <p className="panel-muted">Removing galleries and media from Cloudflare… This may take a minute for large clients.</p>}
        {error && <p className="panel-error">{error}</p>}
        <div className="dialog-actions">
          <button className="panel-button panel-button--danger" type="submit" disabled={busy || confirmName.trim().toLowerCase() !== clientName.trim().toLowerCase()}>
            {busy ? "Deleting…" : "Delete permanently"}
          </button>
          <button className="panel-button-quiet" type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}