"use client";

import { useState } from "react";

type Props = {
  eventName: string;
  open: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

export function ReopenGalleryDialog({ eventName, open, busy, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState("");

  if (!open) return null;

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="reopen-gallery-title">
      <div className="panel-card">
        <h2 id="reopen-gallery-title">Reopen gallery for client?</h2>
        <p>
          <strong>{eventName}</strong> will be unlocked. The client can view photos and change favourites and album
          selections again.
        </p>
        <label className="panel-span">
          Reason for reopening
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={4}
            placeholder="Explain why the gallery is being reopened…"
            autoFocus
          />
        </label>
        <p className="panel-kicker">The client will receive an in-app notification with this reason.</p>
        <div className="panel-actions">
          <button
            type="button"
            className="panel-button"
            disabled={busy || reason.trim().length < 10}
            onClick={() => onConfirm(reason.trim())}
          >
            Reopen gallery
          </button>
          <button type="button" className="panel-button-quiet" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}