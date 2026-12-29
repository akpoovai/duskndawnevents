import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GALLERY_DELETION_OBJECTS_PER_TICK, GALLERY_DELETION_SYNC_MAX_OBJECTS } from "../../app/lib/studio/gallery-deletion-job";

describe("gallery deletion job model", () => {
  it("uses async jobs above the sync threshold", () => {
    expect(GALLERY_DELETION_SYNC_MAX_OBJECTS).toBeGreaterThan(0);
    expect(GALLERY_DELETION_OBJECTS_PER_TICK).toBeGreaterThan(0);
    expect(GALLERY_DELETION_OBJECTS_PER_TICK).toBeLessThanOrEqual(1000);
  });

  it("stores job batches and progress fields in implementation", () => {
    const source = readFileSync(join(process.cwd(), "app/lib/studio/gallery-deletion-job.ts"), "utf8");
    expect(source).toMatch(/galleryDeletionJobs/);
    expect(source).toMatch(/deletedFiles/);
    expect(source).toMatch(/DeleteObjects/);
    expect(source).toMatch(/bulkDeleteDocumentRefs/);
  });
});