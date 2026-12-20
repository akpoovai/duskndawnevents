import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  R2BackupInterruptedError,
  corruptBackupObject,
  deleteBucketObject,
  fileExists,
  getBackupVersion,
  getBucketObject,
  incompleteMarkerFile,
  listMediaKeys,
  objectExists,
  putBucketObject,
  readManifest,
  restoreObject,
  runR2Backup,
  runRetentionCleanup,
  sha256,
  successManifestFile,
  successfulManifestExists,
  verifyBackup,
  type ObjectMetadata,
  type R2BackupRoots,
} from "../../scripts/local-backup/r2-simulate";

const DATE = "2026-12-19";

const PHOTO: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "ceremony.jpg" };
const VIDEO: ObjectMetadata = { contentType: "video/mp4", cacheControl: "private, max-age=0", originalFilename: "ceremony.mp4" };
const ALBUM: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "album-proof.pdf" };
const PAGE: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "album-page.jpg" };
const DOCUMENT: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "agreement.pdf" };

type Sample = {
  photoKey: string;
  videoKey: string;
  albumKey: string;
  pageKey: string;
  documentKey: string;
};

let roots: R2BackupRoots;
let sample: Sample;

async function seedSample() {
  sample = {
    photoKey: "events/event-r2/originals/photo.jpg",
    videoKey: "events/event-r2/originals/video.mp4",
    albumKey: "events/event-r2/albums/primary-rev1.pdf",
    pageKey: "album-projects/album-r2/pages/page-1-v1.jpg",
    documentKey: "clients/client-r2/documents/agreement.pdf",
  };
  await putBucketObject(roots.liveBucket, sample.photoKey, "photo-bytes", PHOTO);
  await putBucketObject(roots.liveBucket, sample.videoKey, "video-bytes-longer", VIDEO);
  await putBucketObject(roots.liveBucket, sample.albumKey, "album-proof", ALBUM);
  await putBucketObject(roots.liveBucket, sample.pageKey, "album-page", PAGE);
  await putBucketObject(roots.liveBucket, sample.documentKey, "client-document", DOCUMENT);
}

beforeEach(async () => {
  const workDir = await mkdtemp(path.join(os.tmpdir(), "dusk-r2-backup-"));
  roots = {
    workDir,
    liveBucket: path.join(workDir, "live-bucket"),
    backupBucket: path.join(workDir, "backup-bucket"),
  };
  await seedSample();
});

afterEach(async () => {
  if (roots?.workDir) await rm(roots.workDir, { recursive: true, force: true });
});

describe("cloudflare r2 backup simulation", () => {
  it("copies media with original keys, metadata, sizes and SHA-256 hashes", async () => {
    const manifest = await runR2Backup(roots, { date: DATE });
    expect(manifest.status).toBe("success");
    expect(manifest.objectCount).toBe(5);
    expect(await listMediaKeys(roots.backupBucket)).toEqual(await listMediaKeys(roots.liveBucket));

    for (const [key, metadata] of [
      [sample.photoKey, PHOTO],
      [sample.videoKey, VIDEO],
      [sample.albumKey, ALBUM],
      [sample.pageKey, PAGE],
      [sample.documentKey, DOCUMENT],
    ] as const) {
      const live = await getBucketObject(roots.liveBucket, key);
      const backup = await getBucketObject(roots.backupBucket, key);
      expect(backup.key).toBe(key);
      expect(backup.buffer.equals(live.buffer)).toBe(true);
      expect(backup.size).toBe(live.size);
      expect(backup.sha256).toBe(sha256(live.buffer));
      expect(backup.metadata).toEqual(metadata);
      expect(manifest.objects.find((object) => object.key === key)).toMatchObject({
        size: live.size,
        sha256: live.sha256,
        metadata,
        state: "current",
      });
    }
  });

  it("preserves the previous photograph version after a same-key replacement", async () => {
    await runR2Backup(roots, { date: DATE });
    const previous = await getBucketObject(roots.liveBucket, sample.photoKey);
    await putBucketObject(roots.liveBucket, sample.photoKey, "replacement-photo", {
      ...PHOTO,
      originalFilename: "ceremony-replaced.jpg",
    });
    const manifest = await runR2Backup(roots, { date: DATE });
    const version = await getBackupVersion(roots.backupBucket, DATE, sample.photoKey);
    const current = await getBucketObject(roots.backupBucket, sample.photoKey);

    expect(version.buffer.equals(previous.buffer)).toBe(true);
    expect(version.sha256).toBe(previous.sha256);
    expect(version.metadata).toEqual(PHOTO);
    expect(current.buffer.toString()).toBe("replacement-photo");
    expect(current.metadata.originalFilename).toBe("ceremony-replaced.jpg");
    expect(manifest.versions.find((item) => item.key === sample.photoKey)?.sha256).toBe(previous.sha256);
  });

  it("keeps a deleted live photograph in backup and restores the original key", async () => {
    await runR2Backup(roots, { date: DATE });
    const original = await getBucketObject(roots.liveBucket, sample.photoKey);
    await deleteBucketObject(roots.liveBucket, sample.photoKey);
    expect(await objectExists(roots.liveBucket, sample.photoKey)).toBe(false);

    const manifest = await runR2Backup(roots, { date: "2026-12-20" });
    expect(await objectExists(roots.backupBucket, sample.photoKey)).toBe(true);
    expect(manifest.objects.find((object) => object.key === sample.photoKey)).toMatchObject({
      state: "deleted-from-live",
      deletedAt: "2026-12-20",
      sha256: original.sha256,
    });

    const restored = await restoreObject(roots.backupBucket, roots.liveBucket, sample.photoKey);
    const live = await getBucketObject(roots.liveBucket, sample.photoKey);
    expect(restored.key).toBe(sample.photoKey);
    expect(live.buffer.equals(original.buffer)).toBe(true);
    expect(live.metadata).toEqual(PHOTO);
  });

  it("interrupts safely, resumes without duplicates, and never marks an incomplete backup successful", async () => {
    await expect(runR2Backup(roots, { date: DATE, interruptAfterObjects: 2 })).rejects.toBeInstanceOf(R2BackupInterruptedError);
    expect(await successfulManifestExists(roots.backupBucket, DATE)).toBe(false);
    expect(await fileExists(successManifestFile(roots.backupBucket, DATE))).toBe(false);
    expect(await fileExists(incompleteMarkerFile(roots.backupBucket, DATE))).toBe(true);

    const partialKeys = await listMediaKeys(roots.backupBucket);
    expect(partialKeys.length).toBeGreaterThan(0);
    expect(partialKeys.length).toBeLessThan(5);

    const resumed = await runR2Backup(roots, { date: DATE, resume: true });
    const backupKeys = await listMediaKeys(roots.backupBucket);
    expect(resumed.status).toBe("success");
    expect(resumed.objectCount).toBe(5);
    expect(backupKeys).toHaveLength(5);
    expect(new Set(backupKeys).size).toBe(5);
    expect(await successfulManifestExists(roots.backupBucket, DATE)).toBe(true);
    expect(await fileExists(incompleteMarkerFile(roots.backupBucket, DATE))).toBe(false);
  });

  it("records manifest keys, sizes, hashes and status, and detects missing or corrupted objects", async () => {
    const manifest = await runR2Backup(roots, { date: DATE });
    expect(manifest.status).toBe("success");
    expect(manifest.objects.map((object) => object.key).sort()).toEqual((await listMediaKeys(roots.liveBucket)).sort());
    expect(manifest.objects.every((object) => object.size > 0 && object.sha256.length === 64)).toBe(true);
    expect(await verifyBackup(roots.backupBucket, DATE)).toMatchObject({ ok: true, missing: [], corrupted: [] });

    await deleteBucketObject(roots.backupBucket, sample.videoKey);
    const missing = await verifyBackup(roots.backupBucket, DATE);
    expect(missing.ok).toBe(false);
    expect(missing.missing).toEqual([sample.videoKey]);

    await putBucketObject(roots.backupBucket, sample.videoKey, "video-bytes-longer", VIDEO);
    await corruptBackupObject(roots.backupBucket, sample.albumKey);
    const corrupted = await verifyBackup(roots.backupBucket, DATE);
    expect(corrupted.ok).toBe(false);
    expect(corrupted.corrupted).toEqual([sample.albumKey]);
  });

  it("applies 30-day version and 90-day deleted-object retention without removing the newest successful backup", async () => {
    await runR2Backup(roots, { date: "2026-09-01" });
    await putBucketObject(roots.liveBucket, sample.photoKey, "replacement-photo", PHOTO);
    await runR2Backup(roots, { date: "2026-09-02" });
    await deleteBucketObject(roots.liveBucket, sample.videoKey);
    await runR2Backup(roots, { date: "2026-09-03" });

    await putBucketObject(roots.liveBucket, sample.photoKey, "latest-photo", PHOTO);
    await deleteBucketObject(roots.liveBucket, sample.documentKey);
    const newest = await runR2Backup(roots, { date: DATE });
    expect(newest.status).toBe("success");
    expect(await objectExists(roots.backupBucket, sample.videoKey)).toBe(true);
    expect(await objectExists(roots.backupBucket, sample.documentKey)).toBe(true);

    const cleanup = await runRetentionCleanup(roots.backupBucket, DATE);
    expect(cleanup.newestSuccessfulDate).toBe(DATE);
    expect(cleanup.removedVersions).toContain(`2026-09-02:${sample.photoKey}`);
    expect(cleanup.removedDeleted).toContain(sample.videoKey);
    expect(cleanup.removedDeleted).not.toContain(sample.documentKey);
    expect(await objectExists(roots.backupBucket, sample.videoKey)).toBe(false);
    expect(await objectExists(roots.backupBucket, sample.documentKey)).toBe(true);
    expect((await getBackupVersion(roots.backupBucket, DATE, sample.photoKey)).buffer.toString()).toBe("replacement-photo");
    expect(await successfulManifestExists(roots.backupBucket, DATE)).toBe(true);
    expect((await readManifest(roots.backupBucket, DATE)).status).toBe("success");

    for (const key of [sample.photoKey, sample.albumKey, sample.pageKey]) {
      expect(await objectExists(roots.backupBucket, key)).toBe(true);
      expect(cleanup.remainingCurrentKeys).toContain(key);
    }
    expect((await getBucketObject(roots.backupBucket, sample.photoKey)).buffer.toString()).toBe("latest-photo");
  });
});
