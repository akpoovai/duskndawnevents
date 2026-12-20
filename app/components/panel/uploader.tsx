"use client";

import { useMemo, useRef, useState } from "react";

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

type Item = {
  id: string;
  file: File;
  progress: number;
  status: "queued" | "uploading" | "done" | "failed" | "cancelled";
  error?: string;
  assetId?: string;
  idempotencyKey: string;
};

type Stop = {
  aborted: boolean;
  abort: () => void;
  assetId?: string;
};

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

function contentType(file: File) {
  if (file.type && Object.values(TYPES).includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[ext] ?? file.type;
}

function putFile(url: string, body: Blob, type: string, onProgress: (loaded: number) => void, signal: Stop) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    signal.abort = () => xhr.abort();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader("etag") ?? "");
      else reject(new Error("Upload failed."));
    };
    xhr.onerror = () => reject(new Error("Network error."));
    xhr.onabort = () => reject(new Error("Cancelled."));
    xhr.send(body);
  });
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
  const [items, setItems] = useState<Item[]>([]);
  const stops = useRef(new Map<string, Stop>());

  const overall = useMemo(() => {
    if (!items.length) return 0;
    return Math.round(items.reduce((sum, item) => sum + item.progress, 0) / items.length);
  }, [items]);

  function addFiles(files: FileList | File[]) {
    const next = Array.from(files).map((file) => ({
      id: crypto.randomUUID(),
      file,
      progress: 0,
      status: "queued" as const,
      idempotencyKey: crypto.randomUUID(),
    }));
    setItems((current) => [...current, ...next]);
    next.forEach((item) => void upload(item));
  }

  async function discardUpload(assetId: string | undefined) {
    if (!assetId) return;
    await call(`/api/uploads/${assetId}/abort`, { method: "POST" }).catch(() => undefined);
  }

  async function upload(item: Item, resumed = false) {
    const type = contentType(item.file);
    const stop: Stop = { aborted: false, abort: () => undefined, assetId: item.assetId };
    stops.current.set(item.id, stop);
    setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "uploading", error: undefined } : entry)));
    try {
      const started = await call("/api/uploads", {
        method: "POST",
        body: JSON.stringify({
          eventId,
          idempotencyKey: item.idempotencyKey,
          contentType: type,
          contentLength: item.file.size,
          filename: item.file.name,
          subGalleryId,
          ...(replaceAssetId ? { replaceAssetId } : {}),
        }),
      });
      if (typeof started.assetId === "string") {
        item.assetId = started.assetId;
        stop.assetId = started.assetId;
        setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, assetId: started.assetId as string } : entry)));
      }
      if (stop.aborted) {
        await discardUpload(stop.assetId);
        setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "cancelled" } : entry)));
        return;
      }
      if (!resumed && (started.status === "failed" || started.status === "aborted" || (started.mode === "single" && typeof started.url !== "string"))) {
        return upload({ ...item, idempotencyKey: crypto.randomUUID(), assetId: undefined, progress: 0 }, true);
      }
      if (started.mode === "single" && typeof started.url === "string") {
        await putFile(started.url, item.file, type, (loaded) => updateProgress(item.id, loaded / item.file.size), stop);
      } else if (started.mode === "multipart") {
        const partSize = Number(started.partSize);
        const partCount = Number(started.partCount);
        const parts: { partNumber: number; etag: string }[] = [];
        for (let index = 0; index < partCount; index += 25) {
          const partNumbers = Array.from({ length: Math.min(25, partCount - index) }, (_, offset) => index + offset + 1);
          const signed = await call(`/api/uploads/${started.assetId}/parts`, {
            method: "POST",
            body: JSON.stringify({ partNumbers }),
          });
          const signedParts = signed.parts as { partNumber: number; url: string }[];
          for (const part of signedParts) {
            const start = (part.partNumber - 1) * partSize;
            const slice = item.file.slice(start, Math.min(start + partSize, item.file.size));
            const etag = await putFile(part.url, slice, type, (loaded) => updateProgress(item.id, (start + loaded) / item.file.size), stop);
            parts.push({ partNumber: part.partNumber, etag });
          }
        }
        await call(`/api/uploads/${started.assetId}/complete`, { method: "POST", body: JSON.stringify({ parts }) });
      } else {
        throw new Error("This upload can no longer continue.");
      }
      if (started.mode === "single") {
        await call(`/api/uploads/${started.assetId}/complete`, { method: "POST", body: "{}" });
      }
      if (stop.aborted) {
        await discardUpload(stop.assetId);
        setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "cancelled" } : entry)));
        return;
      }
      setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "done", progress: 1 } : entry)));
      if (replaceAssetId) setItems([]);
      onUploaded();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      if (stop.aborted || message === "Cancelled.") {
        await discardUpload(stop.assetId);
        setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "cancelled", error: undefined } : entry)));
        return;
      }
      await discardUpload(stop.assetId);
      setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "failed", error: message } : entry)));
    }
  }

  function updateProgress(id: string, progress: number) {
    setItems((current) => current.map((entry) => (entry.id === id ? { ...entry, progress } : entry)));
  }

  async function cancel(item: Item) {
    const stop = stops.current.get(item.id);
    if (stop) {
      stop.aborted = true;
      stop.abort();
      await discardUpload(stop.assetId ?? item.assetId);
    }
    setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: "cancelled" } : entry)));
  }

  const replaceMode = Boolean(replaceAssetId);

  return (
    <section className="panel-section">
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
      <div
        className="drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const files = event.dataTransfer.files;
          if (replaceMode && files.length) addFiles([files[0]]);
          else addFiles(files);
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
              if (replaceMode) addFiles([event.target.files[0]]);
              else addFiles(event.target.files);
            }}
          />
        </label>
        {replaceMode && onReplaceCancelled && (
          <button type="button" className="panel-button-quiet" onClick={onReplaceCancelled}>
            Cancel replace
          </button>
        )}
      </div>
      {items.length > 0 && (
        <div className="progress" aria-label="Overall upload progress">
          <span style={{ width: `${overall * 100}%` }} />
        </div>
      )}
      <div className="panel-list">
        {items.map((item) => (
          <article key={item.id}>
            <div>
              <strong>{item.file.name}</strong>
              <p className="panel-status">{item.status} · {Math.round(item.progress * 100)}%</p>
              {item.error && <p className="panel-error">{item.error}</p>}
            </div>
            <div>
              {item.status === "failed" && <button className="panel-button-quiet" onClick={() => upload(item)}>Retry</button>}
              {item.status === "uploading" && <button className="panel-button-quiet" onClick={() => cancel(item)}>Cancel</button>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
