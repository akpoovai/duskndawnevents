"use client";

import { useState } from "react";

type DeletionCall = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

type Progress = {
  totalFiles: number;
  deletedFiles: number;
  phase: string;
  status: string;
};

export function DeleteGalleryDialog({
  galleryName,
  eventId,
  call,
  onCancel,
  onComplete,
}: {
  galleryName: string;
  eventId: string;
  call: DeletionCall;
  onCancel: () => void;
  onComplete: (message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);

  async function runJob(jobId: string, initial?: Partial<Progress>) {
    let totalFiles = Number(initial?.totalFiles ?? 0);
    let deletedFiles = Number(initial?.deletedFiles ?? 0);
    let phase = String(initial?.phase ?? "storage");
    let done = false;
    let resultMessage = "";

    while (!done) {
      const step = await call(`/api/admin/events/${eventId}/deletion-jobs/${jobId}`, { method: "POST" });
      totalFiles = Number(step.totalFiles ?? totalFiles);
      deletedFiles = Number(step.deletedFiles ?? deletedFiles);
      phase = String(step.phase ?? phase);
      done = step.done === true || step.status === "completed";
      if (step.status === "failed" && step.error) {
        throw new Error(String(step.error));
      }
      setProgress({ totalFiles, deletedFiles, phase, status: String(step.status ?? "running") });
      if (step.result && typeof step.result === "object" && step.result !== null && "message" in step.result) {
        const message = (step.result as { message?: string }).message;
        if (message) resultMessage = message;
      }
      if (!done && step.status !== "failed") {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }

    return resultMessage || "Gallery permanently deleted.";
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    setProgress(null);
    try {
      const started = await call(`/api/admin/events/${eventId}`, { method: "DELETE" });
      if (started.async === true && typeof started.jobId === "string") {
        setProgress({
          totalFiles: Number(started.totalFiles ?? 0),
          deletedFiles: Number(started.deletedFiles ?? 0),
          phase: String(started.phase ?? "storage"),
          status: String(started.status ?? "running"),
        });
        const message = await runJob(started.jobId, {
          totalFiles: Number(started.totalFiles ?? 0),
          deletedFiles: Number(started.deletedFiles ?? 0),
          phase: String(started.phase ?? "storage"),
        });
        await onComplete(message);
        return;
      }
      const message = String(started.message ?? "Gallery permanently deleted.");
      await onComplete(message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this gallery.");
      setBusy(false);
    }
  }

  const progressPct =
    progress && progress.totalFiles > 0 ? Math.min(100, Math.round((progress.deletedFiles / progress.totalFiles) * 100)) : 0;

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
        {busy && progress && progress.totalFiles > 0 ? (
          <p className="panel-status" aria-live="polite">
            Deleting media: <strong>{progress.deletedFiles}</strong> / {progress.totalFiles} files ({progressPct}%)
            {progress.phase === "firestore" ? " · Removing gallery records…" : null}
            {progress.phase === "client_login" ? " · Updating client login…" : null}
          </p>
        ) : busy ? (
          <p className="panel-status" aria-live="polite">
            Deleting…
          </p>
        ) : null}
        {error ? (
          <p className="panel-error" role="alert">
            {error}
          </p>
        ) : null}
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