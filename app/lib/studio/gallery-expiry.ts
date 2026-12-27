import "server-only";

import { ForbiddenError } from "../auth-server";

export {
  daysUntilGalleryExpiry,
  formatGalleryExpiryLabel,
  galleryExpiryStatus,
  galleryTodayKey,
  GALLERY_EXPIRING_SOON_DAYS,
  isGalleryExpired,
  type GalleryExpiryStatus,
} from "./gallery-expiry-display";

import { isGalleryExpired } from "./gallery-expiry-display";

export function assertClientGalleryNotExpired(event: { galleryExpiryDate: string }) {
  if (isGalleryExpired(event.galleryExpiryDate)) {
    throw new ForbiddenError("This gallery has expired. Contact Dusk & Dawn Events for access.");
  }
}