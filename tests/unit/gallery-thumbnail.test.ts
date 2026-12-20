import { describe, expect, it } from "vitest";
import {
  clampThumbnailWidth,
  parsePreviewWidth,
  thumbnailPixelWidth,
} from "../../app/lib/gallery-thumbnail";

describe("gallery thumbnail sizing", () => {
  it("uses rendered thumbnail size and device pixel ratio", () => {
    expect(thumbnailPixelWidth(180, 1)).toBe(180);
    expect(thumbnailPixelWidth(220, 2)).toBe(440);
    expect(thumbnailPixelWidth(354, 3)).toBe(1062);
  });

  it("clamps thumbnail and preview widths", () => {
    expect(clampThumbnailWidth(40)).toBe(160);
    expect(clampThumbnailWidth(4000)).toBe(1280);
    expect(parsePreviewWidth(null)).toBe(1920);
    expect(parsePreviewWidth("240")).toBe(240);
    expect(parsePreviewWidth("12")).toBe(160);
  });
});
