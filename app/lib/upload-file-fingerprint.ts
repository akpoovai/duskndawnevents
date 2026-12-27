const SAMPLE_BYTES = 256 * 1024;

function toHex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Stable identity for duplicate detection and idempotency (samples start of file + metadata). */
export async function fingerprintFile(file: File): Promise<string> {
  const sample = await file.slice(0, Math.min(file.size, SAMPLE_BYTES)).arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", sample);
  return `${file.name}|${file.size}|${file.lastModified}|${toHex(digest)}`;
}

export function idempotencyKeyFromFingerprint(eventId: string, fingerprint: string) {
  const raw = `${eventId}:${fingerprint}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) {
    hash = (Math.imul(31, hash) + raw.charCodeAt(index)) | 0;
  }
  const token = Math.abs(hash).toString(36);
  const safe = fingerprint.replace(/[^a-zA-Z0-9]/g, "").slice(0, 80);
  const key = `up_${token}_${safe}`.slice(0, 128);
  return key.length >= 8 ? key : `up_${token}_file`;
}

export function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}