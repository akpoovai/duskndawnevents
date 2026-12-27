import { formatGalleryExpiryLabel } from "../../lib/studio/gallery-expiry-display";

type Props = {
  eventName?: string;
  galleryExpiryDate?: string;
};

export function GalleryExpiredScreen({ eventName, galleryExpiryDate }: Props) {
  const formatted = galleryExpiryDate ? formatGalleryExpiryLabel(galleryExpiryDate) : "";
  return (
    <section className="panel-section gallery-locked-screen" aria-labelledby="gallery-expired-title">
      <p className="panel-kicker">Gallery access ended</p>
      <h1 id="gallery-expired-title">{eventName ? `${eventName} has expired` : "This gallery has expired"}</h1>
      <p className="gallery-locked-lead">
        Your private viewing period for this gallery has ended{formatted ? ` on ${formatted}` : ""}. Your photographs and
        selections remain safely stored with Dusk &amp; Dawn Events.
      </p>
      <p className="panel-status">
        If you need extended access or have questions about your album, please contact the studio — we are happy to help.
      </p>
    </section>
  );
}