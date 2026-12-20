import { describe, expect, it } from "vitest";
import { albumReviewPixelWidth, albumThumbPixelWidth } from "../../app/lib/album-preview";

describe("album preview sizing", () => {
  it("sizes thumbnail previews from the 72px strip and device pixel ratio", () => {
    expect(albumThumbPixelWidth(72, 1)).toBe(160);
    expect(albumThumbPixelWidth(72, 2)).toBe(160);
    expect(albumThumbPixelWidth(72, 3)).toBe(216);
    expect(albumThumbPixelWidth(72, 4)).toBe(240);
  });

  it("sizes the review frame from the rendered box, and uses the viewport when enlarged", () => {
    expect(albumReviewPixelWidth(640, 480, 1280, 800, 1, false)).toBe(640);
    expect(albumReviewPixelWidth(200, 180, 1280, 800, 1, false)).toBe(320);
    expect(albumReviewPixelWidth(640, 480, 1280, 800, 2, true)).toBe(2560);
    expect(albumReviewPixelWidth(640, 480, 390, 844, 3, true)).toBe(2532);
  });
});
