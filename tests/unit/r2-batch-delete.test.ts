import { describe, expect, it, vi } from "vitest";

describe("R2 batch delete sizing", () => {
  it("documents the per-request object limit used for gallery deletion", async () => {
    const { R2_DELETE_OBJECTS_MAX } = await import("../../app/lib/r2-delete");
    expect(R2_DELETE_OBJECTS_MAX).toBe(1000);
  });

  it("estimates API round trips before and after batching", () => {
    const fileCounts = [10, 500, 2000];
    const before = (count: number) => count * 2;
    const after = (count: number) => Math.ceil(count / 1000);
    for (const count of fileCounts) {
      expect(after(count)).toBeLessThan(before(count));
      expect(after(500)).toBe(1);
      expect(before(500)).toBe(1000);
    }
  });
});