import { UPLOAD_QUEUE_CONFIG } from "./upload-queue-config";

export type UploadQueueStatus =
  | "waiting"
  | "uploading"
  | "processing"
  | "completed"
  | "failed"
  | "paused"
  | "skipped"
  | "uncertain";

export type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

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

export function contentType(file: File) {
  if (file.type && Object.values(TYPES).includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[ext] ?? file.type;
}

export type UploadControl = {
  aborted: boolean;
  pauseRequested: boolean;
  abort: () => void;
  assetId?: string;
};

export function isTransientUploadError(message: string, httpStatus?: number) {
  if (httpStatus && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408 && httpStatus !== 429) {
    return false;
  }
  const lowered = message.toLowerCase();
  if (lowered.includes("valid") || lowered.includes("required") || lowered.includes("cannot be")) return false;
  if (lowered.includes("idempotency") || lowered.includes("different file")) return false;
  return (
    lowered.includes("network") ||
    lowered.includes("failed.") ||
    lowered.includes("could not") ||
    lowered.includes("timeout") ||
    lowered.includes("502") ||
    lowered.includes("503") ||
    lowered.includes("504") ||
    httpStatus === 408 ||
    httpStatus === 429 ||
    httpStatus === 502 ||
    httpStatus === 503
  );
}

export function putFile(
  url: string,
  body: Blob,
  type: string,
  onProgress: (loaded: number) => void,
  control: UploadControl,
) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    control.abort = () => xhr.abort();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && !control.aborted && !control.pauseRequested) {
        onProgress(event.loaded);
      }
    };
    xhr.onload = () => {
      if (control.aborted || control.pauseRequested) {
        reject(new Error("Paused."));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader("etag") ?? "");
      else reject(new Error(`Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Network error."));
    xhr.onabort = () => reject(new Error(control.pauseRequested ? "Paused." : "Cancelled."));
    xhr.send(body);
  });
}

export async function discardUpload(call: Call, assetId: string | undefined) {
  if (!assetId) return;
  await call(`/api/uploads/${assetId}/abort`, { method: "POST" }).catch(() => undefined);
}

export type RunUploadInput = {
  eventId: string;
  file: File;
  subGalleryId: string;
  idempotencyKey: string;
  replaceAssetId?: string;
  call: Call;
  control: UploadControl;
  onProgress: (ratio: number) => void;
  onAssetId: (assetId: string) => void;
  onProcessing: () => void;
};

export async function runGalleryUpload(input: RunUploadInput) {
  const type = contentType(input.file);
  const { control, call, file, eventId, subGalleryId, idempotencyKey, replaceAssetId } = input;

  const started = await call("/api/uploads", {
    method: "POST",
    body: JSON.stringify({
      eventId,
      idempotencyKey,
      contentType: type,
      contentLength: file.size,
      filename: file.name,
      subGalleryId,
      ...(replaceAssetId ? { replaceAssetId } : {}),
    }),
  });

  if (typeof started.assetId === "string") {
    input.onAssetId(started.assetId);
    control.assetId = started.assetId;
  }

  if (control.aborted || control.pauseRequested) {
    throw new Error("Paused.");
  }

  if (started.status === "completed" && typeof started.assetId === "string") {
    input.onProgress(1);
    return { assetId: started.assetId as string, alreadyCompleted: true };
  }

  if (
    started.status === "failed" ||
    started.status === "aborted" ||
    (started.mode === "single" && typeof started.url !== "string" && started.status !== "uploading")
  ) {
    throw new Error("This upload could not be started.");
  }

  if (started.mode === "single" && typeof started.url === "string") {
    await putFile(started.url, file, type, (loaded) => input.onProgress(loaded / file.size), control);
  } else if (started.mode === "multipart") {
    const partSize = Number(started.partSize);
    const partCount = Number(started.partCount);
    const parts: { partNumber: number; etag: string }[] = [];
    for (let index = 0; index < partCount; index += 25) {
      if (control.aborted || control.pauseRequested) throw new Error("Paused.");
      const partNumbers = Array.from({ length: Math.min(25, partCount - index) }, (_, offset) => index + offset + 1);
      const signed = await call(`/api/uploads/${started.assetId}/parts`, {
        method: "POST",
        body: JSON.stringify({ partNumbers }),
      });
      const signedParts = signed.parts as { partNumber: number; url: string }[];
      for (const part of signedParts) {
        if (control.aborted || control.pauseRequested) throw new Error("Paused.");
        const start = (part.partNumber - 1) * partSize;
        const slice = file.slice(start, Math.min(start + partSize, file.size));
        const etag = await putFile(part.url, slice, type, (loaded) => input.onProgress((start + loaded) / file.size), control);
        parts.push({ partNumber: part.partNumber, etag });
      }
    }
    input.onProcessing();
    await call(`/api/uploads/${started.assetId}/complete`, { method: "POST", body: JSON.stringify({ parts }) });
    return { assetId: String(started.assetId), alreadyCompleted: false };
  } else {
    throw new Error("This upload can no longer continue.");
  }

  if (control.aborted || control.pauseRequested) throw new Error("Paused.");

  input.onProcessing();
  if (started.mode === "single") {
    await call(`/api/uploads/${started.assetId}/complete`, { method: "POST", body: "{}" });
  }

  input.onProgress(1);
  return { assetId: String(started.assetId), alreadyCompleted: false };
}

export function retryDelayMs(attempt: number) {
  return UPLOAD_QUEUE_CONFIG.retryBaseDelayMs * 2 ** Math.max(0, attempt - 1);
}