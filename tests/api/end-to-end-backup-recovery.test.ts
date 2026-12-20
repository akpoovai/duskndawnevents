import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getFirestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import {
  DATE,
  clearRestoreEnvironment,
  createCombinedBackup,
  documentPaths,
  getBackupVersion,
  restoreCombinedBackup,
  restoredAuthPresent,
  runFunctionalChecks,
  verifyCombinedBackup,
  writeRecoveryManifest,
  type EndToEndRoots,
  type SampleIds,
} from "../../scripts/local-backup/end-to-end";
import { exportAuthBackup } from "../../scripts/local-backup/auth-restore";
import {
  corruptBackupObject,
  deleteBucketObject,
  putBucketObject,
  type ObjectMetadata,
} from "../../scripts/local-backup/r2-simulate";
import {
  BackupInterruptedError,
  putLiveObject,
  successfulManifestExists,
} from "../../scripts/local-backup/simulate";
import { assertIsolatedTarget, createPortalUser, deletePortalUser } from "../support/isolated";

const stamp = `e2e${Date.now()}`;
const PHOTO: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "photo.jpg" };
const VIDEO: ObjectMetadata = { contentType: "video/mp4", cacheControl: "private, max-age=0", originalFilename: "video.mp4" };
const ALBUM: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "album.pdf" };
const PAGE: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "page.jpg" };
const DOCUMENT: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "agreement.pdf" };

let roots: EndToEndRoots;
let sample: SampleIds;
const createdUsers: string[] = [];

function db() {
  assertIsolatedTarget();
  return getFirestore(createAdminApp());
}

async function putMedia(key: string, contents: string, metadata: ObjectMetadata) {
  await putLiveObject(roots.liveDir, key, contents);
  await putBucketObject(roots.liveBucket, key, contents, metadata);
}

async function seedSample() {
  const ownerEmail = `e2e-owner-${stamp}@dusk-dawn-test.example`;
  const staffEmail = `e2e-staff-${stamp}@dusk-dawn-test.example`;
  const clientEmail = `e2e-client-${stamp}@dusk-dawn-test.example`;
  const ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "E2E Owner" });
  const staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "E2E Staff" });
  const clientId = await createPortalUser({ email: clientEmail, role: "client", name: "E2E Client" });
  createdUsers.push(ownerId, staffId, clientId);

  const eventId = `event${stamp}`;
  const albumId = `album${stamp}`;
  sample = {
    ownerId,
    staffId,
    clientId,
    eventId,
    albumId,
    photoKey: `events/${eventId}/originals/photo.jpg`,
    videoKey: `events/${eventId}/originals/video.mp4`,
    albumKey: `events/${eventId}/albums/primary-rev1.pdf`,
    pageKey: `album-projects/${albumId}/pages/page-1-v1.jpg`,
    documentKey: `clients/${clientId}/documents/agreement.pdf`,
    finalKey: `events/${eventId}/originals/photo.jpg`,
    ownerEmail,
    staffEmail,
    clientEmail,
  };

  const database = db();
  await database.collection("events").doc(eventId).set({ clientId, name: "E2E Wedding", selectionsLocked: true });
  await database.collection("events").doc(eventId).collection("assets").doc("photo").set({
    key: sample.photoKey,
    contentType: "image/jpeg",
    status: "completed",
    size: 11,
  });
  await database.collection("events").doc(eventId).collection("assets").doc("video").set({
    key: sample.videoKey,
    contentType: "video/mp4",
    status: "completed",
    size: 16,
  });
  await database.collection("events").doc(eventId).collection("selections").doc("photo").set({
    clientId,
    selectedAt: 1_700_000_000_000,
  });
  await database.collection("events").doc(eventId).collection("albums").doc("primary").set({
    eventId,
    designKey: sample.albumKey,
    status: "approved",
    revision: 1,
  });
  await database.collection("events").doc(eventId).collection("albumRevisions").doc("rev1").set({
    eventId,
    key: sample.albumKey,
    revision: 1,
  });
  await database.collection("events").doc(eventId).collection("finalPhotographs").doc("photo").set({
    assetId: "photo",
    storageKey: sample.finalKey,
    fileSize: 11,
    fileType: "image/jpeg",
    state: "current",
  });
  await database.collection("events").doc(eventId).collection("payments").doc("paid").set({
    eventId,
    clientId,
    amount: 25000,
    receiptNumber: "DD-E2E",
  });
  await database.collection("events").doc(eventId).collection("members").doc(staffId).set({
    role: "editor",
    createdAt: 1_700_000_000_100,
  });
  await database.collection("albumProjects").doc(albumId).set({ clientId, eventId, title: "E2E Album", reviewStatus: "finally_approved" });
  await database.collection("albumProjects").doc(albumId).collection("pages").doc("page-1").set({
    imageKey: sample.pageKey,
    pageStatus: "approved",
    revision: 1,
  });
  await database.collection("clients").doc(clientId).collection("documents").doc("agreement").set({
    key: sample.documentKey,
    name: "Agreement",
    type: "agreement",
  });

  await putMedia(sample.photoKey, "photo-bytes", PHOTO);
  await putMedia(sample.videoKey, "video-bytes-xxxx", VIDEO);
  await putMedia(sample.albumKey, "album-proof", ALBUM);
  await putMedia(sample.pageKey, "album-page", PAGE);
  await putMedia(sample.documentKey, "client-document", DOCUMENT);
}

beforeEach(async () => {
  assertIsolatedTarget();
  const workDir = await mkdtemp(path.join(os.tmpdir(), "dusk-e2e-backup-"));
  roots = {
    workDir,
    liveDir: path.join(workDir, "live"),
    backupDir: path.join(workDir, "backup"),
    restoreDir: path.join(workDir, "restore-dataset"),
    liveBucket: path.join(workDir, "live-bucket"),
    backupBucket: path.join(workDir, "backup-bucket"),
    restoreBucket: path.join(workDir, "restore-bucket"),
    monitorDir: path.join(workDir, "monitor"),
  };
  await seedSample();
  await clearRestoreEnvironment(sample);
});

afterEach(async () => {
  if (sample) {
    const database = db();
    await database.collection("events").doc(sample.eventId).collection("assets").doc("photo").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("assets").doc("video").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("selections").doc("photo").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("albums").doc("primary").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("albumRevisions").doc("rev1").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("finalPhotographs").doc("photo").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("payments").doc("paid").delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("members").doc(sample.staffId).delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).delete().catch(() => undefined);
    await database.collection("albumProjects").doc(sample.albumId).collection("pages").doc("page-1").delete().catch(() => undefined);
    await database.collection("albumProjects").doc(sample.albumId).delete().catch(() => undefined);
    await database.collection("clients").doc(sample.clientId).collection("documents").doc("agreement").delete().catch(() => undefined);
    await clearRestoreEnvironment(sample);
  }
  await Promise.all(createdUsers.splice(0).map((uid) => deletePortalUser(uid)));
  if (roots?.workDir) await rm(roots.workDir, { recursive: true, force: true });
});

describe("end-to-end backup and recovery", () => {
  it("backs up, verifies, restores into an isolated environment and passes functional checks", async () => {
    await createCombinedBackup(roots, sample);
    await putMedia(sample.photoKey, "replacement-photo", PHOTO);
    const backup = await createCombinedBackup(roots, sample);
    const version = await getBackupVersion(roots.backupBucket, DATE, sample.photoKey);
    expect(version.buffer.toString()).toBe("photo-bytes");

    const verified = await verifyCombinedBackup(roots, sample);
    expect(verified.ok).toBe(true);
    expect(verified.local?.firestore.documentCount).toBeGreaterThan(5);
    expect(verified.local?.auth.userCount).toBe(3);
    expect(verified.keys.missingObjects).toEqual([]);
    expect(verified.corruptedObjects).toEqual([]);

    const restored = await restoreCombinedBackup(roots, sample);
    const functional = await runFunctionalChecks(roots, sample);
    expect(functional.every((check) => check.ok)).toBe(true);
    expect(await restoredAuthPresent(sample.ownerId)).toBe(true);

    const manifest = await writeRecoveryManifest(roots, {
      status: "success",
      documentsBackedUp: backup.local.firestore.documentCount,
      documentsRestored: restored.documentsRestored,
      authBackedUp: backup.auth.userCount,
      authRestored: restored.authRestored,
      mediaBackedUp: backup.r2.objectCount,
      mediaRestored: restored.mediaRestored,
      missingObjects: verified.missingObjects,
      corruptedObjects: verified.corruptedObjects,
      functionalChecks: functional,
      overallRecoveryStatus: "success",
    });
    expect(manifest).toContain("recovery-manifest.json");
    expect(documentPaths(sample).length).toBe(6);
  });

  it("does not mark interrupted, missing or corrupted backups successful, then recovers on retry", async () => {
    await expect(createCombinedBackup(roots, sample, { interrupt: true })).rejects.toBeInstanceOf(BackupInterruptedError);
    expect(await successfulManifestExists(roots.backupDir, DATE)).toBe(false);
    await expect(restoreCombinedBackup(roots, sample)).rejects.toThrow("incomplete or unverified backup");

    await createCombinedBackup(roots, sample, { resume: true });
    await deleteBucketObject(roots.backupBucket, sample.videoKey);
    const missing = await verifyCombinedBackup(roots, sample);
    expect(missing.ok).toBe(false);
    expect(missing.missingObjects).toContain(sample.videoKey);
    await expect(restoreCombinedBackup(roots, sample)).rejects.toThrow("incomplete or unverified backup");

    await putBucketObject(roots.backupBucket, sample.videoKey, "video-bytes-xxxx", VIDEO);
    await corruptBackupObject(roots.backupBucket, sample.albumKey);
    const corrupted = await verifyCombinedBackup(roots, sample);
    expect(corrupted.ok).toBe(false);
    expect(corrupted.corruptedObjects).toContain(sample.albumKey);
    await expect(restoreCombinedBackup(roots, sample)).rejects.toThrow("incomplete or unverified backup");

    await putBucketObject(roots.backupBucket, sample.albumKey, "album-proof", ALBUM);
    await writeFile(path.join(roots.backupDir, "auth", "hash-parameters.json"), "{}\n");
    await exportAuthBackup([sample.ownerId, sample.staffId, sample.clientId], roots.backupDir);
    const retryVerify = await verifyCombinedBackup(roots, sample);
    expect(retryVerify.ok).toBe(true);
    const restored = await restoreCombinedBackup(roots, sample);
    expect(restored.authRestored).toBe(3);
    const functional = await runFunctionalChecks(roots, sample);
    expect(functional.every((check) => check.ok)).toBe(true);
  });
});
