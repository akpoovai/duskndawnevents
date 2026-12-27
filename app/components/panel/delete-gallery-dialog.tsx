"use client";

import { useState } from "react";

export function DeleteGalleryDialog({
  galleryName,
  onCancel,
  onConfirm,
}: {
  galleryName: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this gallery.");
      setBusy(false);
    }
  }

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-gallery-title">
      <div className="panel-card panel-card--danger">
        <h2 id="delete-gallery-title">Permanently delete gallery</h2>
        <p>
          Are you sure you want to permanently delete this client gallery? All gallery data and uploaded media for this
          gallery will be permanently deleted from Cloudflare and Firestore. This action cannot be undone.
        </p>
        <p>
          Other galleries belonging to the same client will not be affected. If this is the client&apos;s only gallery,
          their portal login will also be removed. If they have other galleries, the shared login will stay active for
          those galleries.
        </p>
        {galleryName ? (
          <p>
            Gallery: <strong>{galleryName}</strong>
          </p>
        ) : null}
        {error ? <p className="panel-error" role="alert">{error}</p> : null}
        <div className="dialog-actions">
          <button className="panel-button panel-button--danger" type="button" disabled={busy} onClick={confirm}>
            {busy ? "Deleting…" : "Permanently delete"}
          </button>
          <button className="panel-button-quiet" type="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}