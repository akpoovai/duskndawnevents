import { describe, expect, it } from "vitest";
import {
  galleryExpiryStatus,
  isGalleryExpired,
} from "../../app/lib/studio/gallery-expiry-display";

describe("gallery expiry (studio timezone calendar dates)", () => {
  it("allows access through the expiry date inclusive", () => {
    expect(isGalleryExpired("2026-12-25", "2026-12-25")).toBe(false);
    expect(isGalleryExpired("2026-12-25", "2026-12-26")).toBe(true);
  });

  it("marks expiring soon within seven days", () => {
    expect(galleryExpiryStatus("2026-12-28", "2026-12-25")).toBe("expiring_soon");
    expect(galleryExpiryStatus("2026-12-25", "2026-12-25")).toBe("expiring_soon");
    expect(galleryExpiryStatus("2027-01-10", "2026-12-25")).toBe("active");
  });
});