import "server-only";

type CachedPreview = {
  body: Buffer;
  contentType: string;
  fallback?: boolean;
  expiresAt: number;
};

const MAX_ENTRIES = 160;
const TTL_MS = 10 * 60 * 1000;

const store = new Map<string, CachedPreview>();

export function previewRenderCacheKey(storageKey: string, width: number, revision: string) {
  return `${storageKey}:${width}:${revision}`;
}

export function readCachedPreview(key: string): CachedPreview | null {
  const row = store.get(key);
  if (!row) return null;
  if (row.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return row;
}

export function writeCachedPreview(
  key: string,
  value: { body: Buffer; contentType: string; fallback?: boolean },
) {
  if (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  store.set(key, {
    body: value.body,
    contentType: value.contentType,
    fallback: value.fallback,
    expiresAt: Date.now() + TTL_MS,
  });
}