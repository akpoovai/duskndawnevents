"use client";

import { useMemo, useRef, useState } from "react";

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

type Item = {
  id: string;
  file: File;
  progress: number;
  status: "queued" | "uploading" | "done" | "failed";
  error?: string;
  replacePageId?: string;
};

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function contentType(file: File) {
  if (file.type && Object.values(TYPES).includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[ext] ?? "image/jpeg";
}

function putFile(url: string, body: Blob, type: string, onProgress: (ratio: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload failed.")));
    xhr.onerror = () => reject(new Error("Network error."));
    xhr.send(body);
  });
}

export function AlbumPageUploader({
  albumId,
  call,
  replacePageId,
  onComplete,
}: {
  albumId: string;
  call: Call;
  replacePageId?: string;
  onComplete: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const overall = useMemo(() => {
    if (!items.length) return 0;
    return Math.round(items.reduce((sum, item) => sum + item.progress, 0) / items.length);
  }, [items]);

  function enqueue(files: FileList | File[]) {
    const next = Array.from(files).map((file) => ({
      id: crypto.randomUUID(),
      file,
      progress: 0,
      status: "queued" as const,
      replacePageId,
    }));
    setItems((current) => [...current, ...next]);
    next.forEach((item) => void uploadOne(item));
  }

  async function uploadOne(item: Item) {
    const type = contentType(item.file);
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, status: "uploading" } : row)));
    try {
      const presign = await call(`/api/admin/albums/${albumId}/pages`, {
        method: "POST",
        body: JSON.stringify({
          action: "presign",
          filename: item.file.name,
          contentType: type,
          size: item.file.size,
          replacePageId: item.replacePageId,
        }),
      });
      const url = String(presign.uploadUrl ?? "");
      await putFile(url, item.file, type, (ratio) => {
        setItems((current) => current.map((row) => (row.id === item.id ? { ...row, progress: Math.round(ratio * 100) } : row)));
      });
      await call(`/api/admin/albums/${albumId}/pages`, {
        method: "POST",
        body: JSON.stringify({
          action: "complete",
          pageId: String(presign.pageId),
          key: String(presign.key),
          filename: item.file.name,
          contentType: type,
          revision: Number(presign.revision),
          replacePageId: item.replacePageId,
        }),
      });
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, status: "done", progress: 100 } : row)));
      onComplete();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, status: "failed", error: message } : row)));
    }
  }

  return (
    <section className="panel-section">
      <p className="panel-kicker">{replacePageId ? "Replace page design" : "Upload album pages"}</p>
      <div
        className="drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (event.dataTransfer.files.length) enqueue(event.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
      >
        <p>Drop JPEG, PNG, or WebP pages here, or click to choose files.</p>
        {items.length > 0 && <p className="panel-kicker">Overall progress · {overall}%</p>}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={!replacePageId}
        hidden
        onChange={(event) => {
          if (event.target.files?.length) enqueue(event.target.files);
          event.target.value = "";
        }}
      />
      <ul className="panel-list">
        {items.map((item) => (
          <li key={item.id} className="panel-section">
            <p>{item.file.name}</p>
            <p className="panel-kicker">
              {item.status}
              {item.error ? ` · ${item.error}` : ""}
            </p>
            {item.status === "failed" && (
              <button className="panel-button-quiet" type="button" onClick={() => uploadOne(item)}>
                Retry
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}