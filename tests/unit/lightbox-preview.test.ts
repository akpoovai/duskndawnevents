import { describe, expect, it } from "vitest";
import { clampLightboxWidth, lightboxPixelWidth, parseLightboxWidth } from "../../app/lib/lightbox-preview";

describe("lightbox preview sizing", () => {
  it("uses viewport size and device pixel ratio", () => {
    expect(lightboxPixelWidth(390, 844, 3)).toBe(2532);
    expect(lightboxPixelWidth(1280, 800, 1)).toBe(1280);
    expect(lightboxPixelWidth(1440, 900, 2)).toBe(2880);
  });

  it("clamps preview widths to a safe range", () => {
    expect(clampLightboxWidth(12)).toBe(320);
    expect(clampLightboxWidth(9000)).toBe(3840);
    expect(parseLightboxWidth(null)).toBe(1920);
    expect(parseLightboxWidth("nope")).toBe(1920);
    expect(parseLightboxWidth("1170")).toBe(1170);
  });
});
