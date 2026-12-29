import { describe, expect, it } from "vitest";
import { mapConcurrent, previewBase64ToObjectUrl } from "../../app/lib/gallery-thumb-load";

describe("gallery-thumb-load", () => {
  it("decodes preview base64 to a blob url", () => {
    const preview = Buffer.from("hello").toString("base64");
    const url = previewBase64ToObjectUrl(preview, "image/jpeg");
    expect(url).toMatch(/^blob:/);
    if (url) URL.revokeObjectURL(url);
  });

  it("returns null for invalid base64", () => {
    expect(previewBase64ToObjectUrl("%%%", "image/jpeg")).toBeNull();
  });

  it("maps with limited concurrency", async () => {
    const order: number[] = [];
    const out = await mapConcurrent([1, 2, 3, 4], 2, async (n) => {
      order.push(n);
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8]);
    expect(order).toHaveLength(4);
  });
});