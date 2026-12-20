export const LIGHTBOX_MIN_WIDTH = 320;
export const LIGHTBOX_MAX_WIDTH = 3840;
export const LIGHTBOX_DEFAULT_WIDTH = 1920;

export function lightboxPixelWidth(viewportWidth: number, viewportHeight: number, devicePixelRatio: number) {
  const css = Math.max(viewportWidth, viewportHeight, 1);
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return clampLightboxWidth(Math.ceil(css * ratio));
}

export function clampLightboxWidth(value: number) {
  if (!Number.isFinite(value)) return LIGHTBOX_DEFAULT_WIDTH;
  return Math.min(LIGHTBOX_MAX_WIDTH, Math.max(LIGHTBOX_MIN_WIDTH, Math.round(value)));
}

export function parseLightboxWidth(raw: string | null) {
  if (raw == null || raw.trim() === "") return LIGHTBOX_DEFAULT_WIDTH;
  const value = Number(raw);
  if (!Number.isFinite(value)) return LIGHTBOX_DEFAULT_WIDTH;
  return clampLightboxWidth(value);
}
