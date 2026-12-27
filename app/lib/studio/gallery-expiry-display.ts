/** Client-safe helpers (no server-only import). Logic mirrors gallery-expiry.ts. */

export const GALLERY_EXPIRING_SOON_DAYS = 7;

export function galleryTodayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function parseGalleryDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return utc;
}

export function isGalleryExpired(galleryExpiryDate: string, today = galleryTodayKey()) {
  const trimmed = galleryExpiryDate.trim();
  if (!trimmed) return false;
  const expiry = parseGalleryDateKey(trimmed);
  const todayUtc = parseGalleryDateKey(today);
  if (expiry === null || todayUtc === null) return false;
  return todayUtc > expiry;
}

export type GalleryExpiryStatus = "none" | "active" | "expiring_soon" | "expired";

export function galleryExpiryStatus(galleryExpiryDate: string, today = galleryTodayKey()): GalleryExpiryStatus {
  const trimmed = galleryExpiryDate.trim();
  if (!trimmed) return "none";
  const expiry = parseGalleryDateKey(trimmed);
  const todayUtc = parseGalleryDateKey(today);
  if (expiry === null || todayUtc === null) return "active";
  if (todayUtc > expiry) return "expired";
  const daysRemaining = Math.floor((expiry - todayUtc) / (24 * 60 * 60 * 1000));
  if (daysRemaining <= GALLERY_EXPIRING_SOON_DAYS) return "expiring_soon";
  return "active";
}

export function daysUntilGalleryExpiry(galleryExpiryDate: string, today = galleryTodayKey()) {
  const trimmed = galleryExpiryDate.trim();
  if (!trimmed) return null;
  const expiry = parseGalleryDateKey(trimmed);
  const todayUtc = parseGalleryDateKey(today);
  if (expiry === null || todayUtc === null) return null;
  return Math.floor((expiry - todayUtc) / (24 * 60 * 60 * 1000));
}

export function formatGalleryExpiryLabel(galleryExpiryDate: string) {
  const trimmed = galleryExpiryDate.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return "";
  const [year, month, day] = trimmed.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}