export const THUMBNAIL_MIN_WIDTH = 160;
export const THUMBNAIL_MAX_WIDTH = 1280;
export const THUMBNAIL_DEFAULT_WIDTH = 640;
export const PREVIEW_MIN_WIDTH = 160;
export const PREVIEW_MAX_WIDTH = 3840;
export const PREVIEW_DEFAULT_WIDTH = 1920;

export function thumbnailPixelWidth(cssWidth: number, devicePixelRatio: number) {
  const css = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : THUMBNAIL_DEFAULT_WIDTH;
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return clampThumbnailWidth(Math.ceil(css * ratio));
}

export function clampThumbnailWidth(value: number) {
  if (!Number.isFinite(value)) return THUMBNAIL_DEFAULT_WIDTH;
  return Math.min(THUMBNAIL_MAX_WIDTH, Math.max(THUMBNAIL_MIN_WIDTH, Math.round(value)));
}

export function parsePreviewWidth(raw: string | null) {
  if (raw == null || raw.trim() === "") return PREVIEW_DEFAULT_WIDTH;
  const value = Number(raw);
  if (!Number.isFinite(value)) return PREVIEW_DEFAULT_WIDTH;
  return Math.min(PREVIEW_MAX_WIDTH, Math.max(PREVIEW_MIN_WIDTH, Math.round(value)));
}

export function measureThumbnailCssWidth(grid: HTMLElement | null) {
  if (!grid) return THUMBNAIL_DEFAULT_WIDTH;
  const card = grid.querySelector(".photo-card");
  if (card instanceof HTMLElement) {
    const width = card.getBoundingClientRect().width;
    if (width > 0) return width;
  }
  return grid.clientWidth || THUMBNAIL_DEFAULT_WIDTH;
}
