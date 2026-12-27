"use client";

import {
  fingerprintFile,
  formatBytes,
  idempotencyKeyFromFingerprint,
} from "../../lib/upload-file-fingerprint";
import { UPLOAD_QUEUE_CONFIG } from "../../lib/upload-queue-config";
import {
  discardUpload,
  isTransientUploadError,
  retryDelayMs,
  runGalleryUpload,
  type Call,
  type UploadControl,
  type UploadQueueStatus,
} from "../../lib/upload-queue-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type QueueItem = {
  id: string;
  file: File;
  fingerprint: string;
  idempotencyKey: string;
  progress: number;
  bytesUploaded: number;
  status: UploadQueueStatus;
  error?: string;
  assetId?: string;
  attempts: number;
  retryAt?: number;
};

function statusLabel(status: UploadQueueStatus) {
  switch (status) {
    case "waiting":
      return "Waiting";
    case "uploading":
      return "Uploading";
    case "processing":
      return "Processing";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "paused":
      return "Paused";
    case "skipped":
      return "Skipped duplicate";
    case "uncertain":
      return "Uncertain (refresh)";
    default:
      return status;
  }
}

function sessionKey(eventId: string) {
  return `${UPLOAD_QUEUE_CONFIG.sessionStorageKeyPrefix}${eventId}`;
}

function idempotencyForItem(eventId: string, item: Pick<QueueItem, "fingerprint" | "attempts">) {
  const suffix = item.attempts > 0 ? `:r${item.attempts}` : "";
  return idempotencyKeyFromFingerprint(eventId, `${item.fingerprint}${suffix}`);
}

export function Uploader({
  eventId,
  call,
  onUploaded,
  subGalleryId = "main",
  replaceAssetId,
  onReplaceCancelled,
  galleryLocked,
}: {
  eventId: string;
  call: Call;
  onUploaded: () => void;
  subGalleryId?: string;
  replaceAssetId?: string;
  onReplaceCancelled?: () => void;
  galleryLocked?: boolean;
}) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [paused, setPaused] = useState(false);
  const [listPage, setListPage] = useState(0);
  const [addingFiles, setAddingFiles] = useState(false);
  const [refreshHint, setRefreshHint] = useState<string | null>(null);

  const itemsRef = useRef<QueueItem[]>([]);
  const controlsRef = useRef(new Map<string, UploadControl>());
  const fingerprintIndexRef = useRef(new Set<string>());
  const pausedRef = useRef(false);
  const pumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeUploadsRef = useRef(0);

  itemsRef.current = items;
  pausedRef.current = paused;

  const replaceMode = Boolean(replaceAssetId);

  const persistSession = useCallback(
    (snapshot: QueueItem[]) => {
      try {
        const record = snapshot.map((item) => ({
          fingerprint: item.fingerprint,
          status: item.status,
          assetId: item.assetId,
          name: item.file.name,
          size: item.file.size,
        }));
        sessionStorage.setItem(sessionKey(eventId), JSON.stringify(record));
      } catch {
        /* quota or private mode */
      }
    },
    [eventId],
  );

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(sessionKey(eventId));
      if (!raw) return;
      const parsed = JSON.parse(raw) as { fingerprint: string; status: string; name: string }[];
      const uncertain = parsed.filter((entry) =>
        ["uploading", "processing", "waiting", "paused", "uncertain"].includes(entry.status),
      );
      if (uncertain.length) {
        setRefreshHint(
          `${uncertain.length} file(s) from this session may need to be selected again to confirm upload status (${uncertain
            .slice(0, 3)
            .map((entry) => entry.name)
            .join(", ")}${uncertain.length > 3 ? "…" : ""}). Completed entries on the server are kept.`,
        );
      }
    } catch {
      /* ignore */
    }
  }, [eventId]);

  useEffect(() => {
    persistSession(items);
  }, [items, persistSession]);

  const stats = useMemo(() => {
    const actionable = items.filter((item) => item.status !== "skipped");
    const total = actionable.length;
    const completed = actionable.filter((item) => item.status === "completed").length;
    const uploading = actionable.filter((item) => item.status === "uploading" || item.status === "processing").length;
    const waiting = actionable.filter((item) => item.status === "waiting" || item.status === "paused").length;
    const failed = actionable.filter((item) => item.status === "failed").length;
    const skipped = items.filter((item) => item.status === "skipped").length;
    const totalBytes = actionable.reduce((sum, item) => sum + item.file.size, 0);
    const uploadedBytes = actionable.reduce(
      (sum, item) => sum + (item.status === "completed" ? item.file.size : item.bytesUploaded),
      0,
    );
    const overallPct = totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 0;
    const completedStorage = actionable
      .filter((item) => item.status === "completed")
      .reduce((sum, item) => sum + item.file.size, 0);
    return {
      total,
      completed,
      uploading,
      waiting,
      failed,
      skipped,
      totalBytes,
      uploadedBytes,
      overallPct,
      completedStorage,
    };
  }, [items]);

  const queueBusy = useMemo(
    () => items.some((item) => item.status === "waiting" || item.status === "uploading" || item.status === "processing"),
    [items],
  );

  const showSummary = items.length > 0 && !queueBusy && !addingFiles;

  function patchItem(id: string, patch: Partial<QueueItem>) {
    setItems((current) => {
      const next = current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry));
      itemsRef.current = next;
      return next;
    });
  }

  function appendItems(created: QueueItem[]) {
    setItems((current) => {
      const next = [...current, ...created];
      itemsRef.current = next;
      return next;
    });
  }

  const pumpQueue = useCallback(() => {
    if (replaceMode || pausedRef.current) return;
    const max = UPLOAD_QUEUE_CONFIG.maxConcurrent;
    const active = itemsRef.current.filter((item) => item.status === "uploading" || item.status === "processing").length;
    if (active >= max) return;
    const slots = max - active;
    const now = Date.now();
    const next = itemsRef.current
      .filter((item) => item.status === "waiting" && (!item.retryAt || item.retryAt <= now))
      .slice(0, slots);
    for (const item of next) {
      void startUploadRef.current(item.id);
    }
  }, [replaceMode]);

  const startUploadRef = useRef<(id: string) => Promise<void>>(async () => undefined);

  const inflightRef = useRef(new Set<string>());

  startUploadRef.current = async (id: string) => {
    if (inflightRef.current.has(id)) return;
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.status !== "waiting") return;
    if (!replaceMode && pausedRef.current) return;
    inflightRef.current.add(id);

    const control: UploadControl = {
      aborted: false,
      pauseRequested: false,
      abort: () => undefined,
      assetId: item.assetId,
    };
    controlsRef.current.set(id, control);

    patchItem(id, { status: "uploading", error: undefined, progress: 0, bytesUploaded: 0 });
    activeUploadsRef.current += 1;

    try {
      const live = itemsRef.current.find((entry) => entry.id === id) ?? item;
      const result = await runGalleryUpload({
        eventId,
        file: live.file,
        subGalleryId,
        idempotencyKey: live.idempotencyKey,
        replaceAssetId,
        call,
        control,
        onAssetId: (assetId) => {
          control.assetId = assetId;
          patchItem(id, { assetId });
        },
        onProcessing: () => patchItem(id, { status: "processing" }),
        onProgress: (ratio) => {
          const bytes = Math.round(item.file.size * ratio);
          patchItem(id, { progress: ratio, bytesUploaded: bytes });
        },
      });

      if (control.pauseRequested || pausedRef.current) {
        patchItem(id, { status: "paused" });
        return;
      }

      patchItem(id, { status: "completed", progress: 1, bytesUploaded: item.file.size, assetId: result.assetId });
      if (replaceMode) {
        setItems([]);
        fingerprintIndexRef.current.clear();
      }
      onUploaded();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      if (message === "Paused." || control.pauseRequested) {
        patchItem(id, { status: "paused", error: undefined });
        return;
      }
      if (control.aborted) {
        patchItem(id, { status: "paused", error: undefined });
        return;
      }

      const attempts = item.attempts + 1;
      const transient = isTransientUploadError(message);
      if (transient && attempts < UPLOAD_QUEUE_CONFIG.maxAutoRetries) {
        const delay = retryDelayMs(attempts);
        const nextKey = idempotencyForItem(eventId, { fingerprint: item.fingerprint, attempts });
        const needsNewSession =
          message.includes("This upload could not be started.") ||
          message.includes("can no longer continue") ||
          message.includes("can no longer be completed");
        if (needsNewSession) {
          await discardUpload(call, control.assetId);
        }
        patchItem(id, {
          status: "waiting",
          attempts,
          idempotencyKey: nextKey,
          retryAt: Date.now() + delay,
          error: `${message} — retrying in ${Math.round(delay / 1000)}s (${attempts}/${UPLOAD_QUEUE_CONFIG.maxAutoRetries})`,
          progress: 0,
          bytesUploaded: 0,
          assetId: needsNewSession ? undefined : item.assetId,
        });
        if (pumpTimerRef.current) clearTimeout(pumpTimerRef.current);
        pumpTimerRef.current = setTimeout(() => {
          pumpTimerRef.current = null;
          pumpQueue();
        }, delay);
        return;
      }

      await discardUpload(call, control.assetId);
      patchItem(id, { status: "failed", error: message, attempts });
    } finally {
      controlsRef.current.delete(id);
      inflightRef.current.delete(id);
      activeUploadsRef.current = Math.max(0, activeUploadsRef.current - 1);
      pumpQueue();
    }
  };

  useEffect(() => {
    pumpQueue();
  }, [items, paused, pumpQueue]);

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    if (replaceMode) {
      await enqueueBatch([list[0]]);
      return;
    }
    await enqueueBatch(list);
  }

  async function enqueueBatch(list: File[]) {
    setAddingFiles(true);
    const chunkSize = 24;
    const created: QueueItem[] = [];
    for (let offset = 0; offset < list.length; offset += chunkSize) {
      const chunk = list.slice(offset, offset + chunkSize);
      const fingerprints = await Promise.all(chunk.map((file) => fingerprintFile(file)));
      for (let index = 0; index < chunk.length; index += 1) {
        const file = chunk[index];
        const fingerprint = fingerprints[index];
        if (fingerprintIndexRef.current.has(fingerprint)) {
          created.push({
            id: crypto.randomUUID(),
            file,
            fingerprint,
            idempotencyKey: idempotencyKeyFromFingerprint(eventId, fingerprint),
            progress: 0,
            bytesUploaded: 0,
            status: "skipped",
            attempts: 0,
          });
          continue;
        }
        fingerprintIndexRef.current.add(fingerprint);
        const queueItem: QueueItem = {
          id: crypto.randomUUID(),
          file,
          fingerprint,
          idempotencyKey: idempotencyKeyFromFingerprint(eventId, fingerprint),
          progress: 0,
          bytesUploaded: 0,
          status: "waiting",
          attempts: 0,
        };
        queueItem.idempotencyKey = idempotencyForItem(eventId, queueItem);
        created.push(queueItem);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    appendItems(created);
    setAddingFiles(false);
    setListPage(0);
    if (replaceMode) {
      const next = created.find((entry) => entry.status === "waiting");
      if (next) void startUploadRef.current(next.id);
    }
  }

  function pauseAll() {
    setPaused(true);
    pausedRef.current = true;
    for (const [id, control] of controlsRef.current) {
      control.pauseRequested = true;
      control.abort();
      patchItem(id, { status: "paused" });
    }
    setItems((current) => {
      const next = current.map((item) =>
        item.status === "waiting"
          ? { ...item, status: "paused" as const }
          : item.status === "uploading" || item.status === "processing"
            ? { ...item, status: "paused" as const }
            : item,
      );
      itemsRef.current = next;
      return next;
    });
  }

  function resumeAll() {
    setPaused(false);
    pausedRef.current = false;
    setItems((current) => {
      const next = current.map((item) =>
        item.status === "paused" ? { ...item, status: "waiting" as const, retryAt: undefined } : item,
      );
      itemsRef.current = next;
      return next;
    });
  }

  async function retryItem(item: QueueItem) {
    if (item.status !== "failed" && item.status !== "uncertain") return;
    fingerprintIndexRef.current.add(item.fingerprint);
    const attempts = item.attempts + 1;
    patchItem(item.id, {
      status: "waiting",
      error: undefined,
      attempts,
      idempotencyKey: idempotencyForItem(eventId, { fingerprint: item.fingerprint, attempts }),
      progress: 0,
      bytesUploaded: 0,
      assetId: undefined,
      retryAt: undefined,
    });
    if (!pausedRef.current) pumpQueue();
  }

  async function retryAllFailed() {
    setItems((current) => {
      const next = current.map((item) => {
        if (item.status !== "failed") return item;
        const attempts = item.attempts + 1;
        return {
          ...item,
          status: "waiting" as const,
          error: undefined,
          attempts,
          idempotencyKey: idempotencyForItem(eventId, { fingerprint: item.fingerprint, attempts }),
          progress: 0,
          bytesUploaded: 0,
          assetId: undefined,
        };
      });
      itemsRef.current = next;
      return next;
    });
    if (!pausedRef.current) pumpQueue();
  }

  const pageSize = UPLOAD_QUEUE_CONFIG.listPageSize;
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(listPage, pageCount - 1);
  const pageItems = items.slice(safePage * pageSize, safePage * pageSize + pageSize);

  return (
    <section className="panel-section upload-queue">
      <p className="panel-kicker">{replaceMode ? "Replace photo" : "Upload"}</p>
      {galleryLocked && !replaceMode && (
        <p className="panel-kicker panel-kicker--muted">
          Client selection is locked. New uploads are saved for the studio only and stay hidden from the client until you reopen the
          gallery.
        </p>
      )}
      {replaceMode && (
        <p className="panel-status">
          The corrected file will replace the existing photo. Client favourites and album selections stay linked to the same photo. A final photograph returns to needs review and is not approved again until someone includes it.
        </p>
      )}
      {refreshHint && <p className="panel-status upload-queue-refresh-hint">{refreshHint}</p>}
      <ul className="upload-queue-note">
        <li>Uploads run in this browser tab only. Closing the tab or browser stops new uploads.</li>
        <li>Up to {UPLOAD_QUEUE_CONFIG.maxConcurrent} files upload at once. Add more files while a batch is running.</li>
      </ul>
      <div
        className="drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void addFiles(event.dataTransfer.files);
        }}
      >
        <p>{replaceMode ? "Drop the replacement file here" : "Drop photographs or films here"}</p>
        <label className="panel-button">
          Browse files
          <input
            className="visually-hidden"
            type="file"
            multiple={!replaceMode}
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime,.mov"
            onChange={(event) => {
              if (!event.target.files) return;
              void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
        {addingFiles && <p className="panel-status">Adding files to the queue…</p>}
        {replaceMode && onReplaceCancelled && (
          <button type="button" className="panel-button-quiet" onClick={onReplaceCancelled}>
            Cancel replace
          </button>
        )}
      </div>

      {items.length > 0 && !replaceMode && (
        <div className="upload-queue-toolbar">
          <button type="button" className="panel-button-quiet" onClick={pauseAll} disabled={paused && !queueBusy}>
            Pause all
          </button>
          <button type="button" className="panel-button-quiet" onClick={resumeAll} disabled={!paused}>
            Resume all
          </button>
        </div>
      )}

      {stats.total > 0 && (
        <div className="upload-queue-summary" aria-live="polite">
          <p className="upload-queue-summary-line">
            <strong>
              {stats.completed} / {stats.total}
            </strong>{" "}
            completed · {stats.uploading} uploading · {stats.waiting} waiting · {stats.failed} failed
            {stats.skipped > 0 ? ` · ${stats.skipped} skipped duplicates` : ""}
          </p>
          <p className="upload-queue-summary-line">
            {formatBytes(stats.uploadedBytes)} / {formatBytes(stats.totalBytes)} ({stats.overallPct}%)
          </p>
          <div className="progress" aria-label="Overall upload progress">
            <span style={{ width: `${stats.overallPct}%` }} />
          </div>
        </div>
      )}

      {showSummary && (
        <div className="upload-queue-final panel-card">
          <p className="panel-kicker">Upload summary</p>
          <ul className="upload-queue-final-list">
            <li>Total selected: {stats.total + stats.skipped}</li>
            <li>Successfully uploaded: {stats.completed}</li>
            <li>Failed: {stats.failed}</li>
            <li>Skipped duplicates: {stats.skipped}</li>
            <li>Total uploaded storage: {formatBytes(stats.completedStorage)}</li>
          </ul>
          {stats.failed > 0 && (
            <button type="button" className="panel-button" onClick={() => void retryAllFailed()}>
              Retry failed files
            </button>
          )}
        </div>
      )}

      {items.length > 0 && (
        <>
          {pageCount > 1 && (
            <div className="upload-queue-pagination">
              <button
                type="button"
                className="panel-button-quiet"
                disabled={safePage === 0}
                onClick={() => setListPage((page) => Math.max(0, page - 1))}
              >
                Previous
              </button>
              <span className="panel-status">
                Page {safePage + 1} of {pageCount} ({items.length} files)
              </span>
              <button
                type="button"
                className="panel-button-quiet"
                disabled={safePage >= pageCount - 1}
                onClick={() => setListPage((page) => Math.min(pageCount - 1, page + 1))}
              >
                Next
              </button>
            </div>
          )}
          <div className="panel-list upload-queue-list">
            {pageItems.map((item) => (
              <article key={item.id} className="upload-queue-row">
                <div>
                  <strong>{item.file.name}</strong>
                  <p className="panel-status">
                    {statusLabel(item.status)} · {formatBytes(item.file.size)} · {Math.round(item.progress * 100)}%
                  </p>
                  {item.error && <p className="panel-error">{item.error}</p>}
                </div>
                <div>
                  {(item.status === "failed" || item.status === "uncertain") && (
                    <button type="button" className="panel-button-quiet" onClick={() => void retryItem(item)}>
                      Retry
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}