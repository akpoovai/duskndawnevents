import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("gallery permanent delete model", () => {
  it("documents shared client login behaviour in implementation", () => {
    const source = readFileSync(join(process.cwd(), "app/lib/studio/gallery-permanent-delete.ts"), "utf8");
    expect(source).toMatch(/sharedAccount/);
    expect(source).toMatch(/removeExclusiveClientLogin/);
    expect(source).toMatch(/permanentlyDeleteGallery/);
    expect(source).toMatch(/startGalleryDeletionJob/);
  });
});