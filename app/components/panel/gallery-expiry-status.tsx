import { formatGalleryExpiryLabel, galleryExpiryStatus, type GalleryExpiryStatus } from "../../lib/studio/gallery-expiry-display";

const LABELS: Record<GalleryExpiryStatus, string> = {
  none: "No expiry set",
  active: "Active",
  expiring_soon: "Expiring soon",
  expired: "Expired",
};

type Props = {
  galleryExpiryDate: string;
  className?: string;
};

export function GalleryExpiryStatusPill({ galleryExpiryDate, className }: Props) {
  const status = galleryExpiryStatus(galleryExpiryDate);
  if (status === "none") return null;
  const label = LABELS[status];
  const formatted = formatGalleryExpiryLabel(galleryExpiryDate);
  return (
    <span className={`gallery-expiry-pill gallery-expiry-pill--${status}${className ? ` ${className}` : ""}`}>
      {label}
      {formatted ? ` · until ${formatted}` : ""}
    </span>
  );
}