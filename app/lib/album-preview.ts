import { clampLightboxWidth, lightboxPixelWidth } from "./lightbox-preview";
import { thumbnailPixelWidth } from "./gallery-thumbnail";

export function albumThumbPixelWidth(cssWidth: number, devicePixelRatio: number) {
  return Math.min(240, thumbnailPixelWidth(cssWidth, devicePixelRatio));
}

export function albumReviewPixelWidth(
  frameWidth: number,
  frameHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  devicePixelRatio: number,
  enlarged: boolean,
) {
  if (enlarged) return lightboxPixelWidth(viewportWidth, viewportHeight, devicePixelRatio);
  const css = Math.max(frameWidth, frameHeight, 320);
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return clampLightboxWidth(Math.ceil(css * ratio));
}
