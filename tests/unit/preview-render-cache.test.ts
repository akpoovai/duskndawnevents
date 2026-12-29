import { describe, expect, it } from "vitest";
import {
  previewRenderCacheKey,
  readCachedPreview,
  writeCachedPreview,
} from "../../app/lib/studio/preview-render-cache";

describe("preview-render-cache", () => {
  it("stores and retrieves preview bytes by storage revision", () => {
    const key = previewRenderCacheKey("events/x/photo.jpg", 640, "1730000000000");
    expect(readCachedPreview(key)).toBeNull();
    writeCachedPreview(key, {
      body: Buffer.from("jpeg-bytes"),
      contentType: "image/jpeg",
    });
    const hit = readCachedPreview(key);
    expect(hit?.contentType).toBe("image/jpeg");
    expect(hit?.body.toString()).toBe("jpeg-bytes");
  });
});