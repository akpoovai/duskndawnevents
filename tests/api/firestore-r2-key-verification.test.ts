import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getFirestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import {
  collectKeyReferences,
  firestoreReferenceStillValid,
  readRestoredObject,
  restoreReferencedObjects,
  verifyFirestoreBackupKeys,
  type VerificationScope,
} from "../../scripts/local-backup/key-verify";
import {
  corruptBackupObject,
  deleteBucketObject,
  getBucketObject,
  listMediaKeys,
  objectExists,
  putBucketObject,
  type ObjectMetadata,
} from "../../scripts/local-backup/r2-simulate";
import { assertIsolatedTarget } from "../support/isolated";

const stamp = `kv${Date.now()}`;

const PHOTO: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "photo.jpg" };
const VIDEO: ObjectMetadata = { contentType: "video/mp4", cacheControl: "private, max-age=0", originalFilename: "video.mp4" };
const FINAL: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "final.jpg" };
const ALBUM: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "album.pdf" };
const PAGE: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "page.jpg" };
const DOCUMENT: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "agreement.pdf" };
const PROFILE: ObjectMetadata = { contentType: "image/jpeg", cacheControl: "private, max-age=0", originalFilename: "profile.jpg" };
const RECEIPT: ObjectMetadata = { contentType: "application/pdf", cacheControl: "private, max-age=0", originalFilename: "receipt.pdf" };

type Sample = {
  clientId: string;
  retainedClientId: string;
  eventId: string;
  deletedEventId: string;
  retainedEventId: string;
  albumId: string;
  photoKey: string;
  videoKey: string;
  finalKey: string;
  albumKey: string;
  previousAlbumKey: string;
  pageKey: string;
  documentKey: string;
  profileKey: string;
  receiptKey: string;
  retainedDocumentKey: string;
  retainedReceiptKey: string;
  replacedKey: string;
  deletedEventPhotoKey: string;
  orphanKey: string;
};

let workDir = "";
let liveBucket = "";
let backupBucket = "";
let restoreBucket = "";
let sample: Sample;
let scope: VerificationScope;

function db() {
  assertIsolatedTarget();
  return getFirestore(createAdminApp());
}

async function putBoth(key: string, contents: string, metadata: ObjectMetadata) {
  await putBucketObject(liveBucket, key, contents, metadata);
  await putBucketObject(backupBucket, key, contents, metadata);
}

async function seedSample() {
  const clientId = `client${stamp}`;
  const retainedClientId = `retained${stamp}`;
  const eventId = `event${stamp}`;
  const deletedEventId = `deleted${stamp}`;
  const retainedEventId = `retevent${stamp}`;
  const albumId = `album${stamp}`;
  sample = {
    clientId,
    retainedClientId,
    eventId,
    deletedEventId,
    retainedEventId,
    albumId,
    photoKey: `events/${eventId}/originals/photo.jpg`,
    videoKey: `events/${eventId}/originals/video.mp4`,
    finalKey: `events/${eventId}/originals/photo.jpg`,
    albumKey: `events/${eventId}/albums/primary-rev2.pdf`,
    previousAlbumKey: `events/${eventId}/albums/primary-rev1.pdf`,
    pageKey: `album-projects/${albumId}/pages/page-1-v1.jpg`,
    documentKey: `clients/${clientId}/documents/agreement.pdf`,
    profileKey: `clients/${clientId}/profile/photo.jpg`,
    receiptKey: `clients/${clientId}/receipts/payment.pdf`,
    retainedDocumentKey: `clients/${retainedClientId}/documents/kept.pdf`,
    retainedReceiptKey: `clients/${retainedClientId}/receipts/kept.pdf`,
    replacedKey: `events/${eventId}/originals/replaced.jpg`,
    deletedEventPhotoKey: `events/${deletedEventId}/originals/gone.jpg`,
    orphanKey: `events/${eventId}/originals/orphan.jpg`,
  };
  scope = {
    eventIds: [eventId, retainedEventId],
    clientIds: [clientId, retainedClientId],
    albumProjectIds: [albumId],
  };

  const database = db();
  await database.collection("clients").doc(clientId).set({
    name: "Key Verify Client",
    email: `key-verify-${stamp}@dusk-dawn-test.example`,
    profilePhotoKey: sample.profileKey,
    status: "active",
  });
  await database.collection("events").doc(eventId).set({ clientId, name: "Key Verify Wedding" });
  await database.collection("events").doc(eventId).collection("assets").doc("photo").set({
    key: sample.photoKey,
    contentType: "image/jpeg",
    size: 11,
    status: "completed",
  });
  await database.collection("events").doc(eventId).collection("assets").doc("video").set({
    key: sample.videoKey,
    contentType: "video/mp4",
    size: 16,
    status: "completed",
  });
  await database.collection("events").doc(eventId).collection("assets").doc("replaced").set({
    key: sample.replacedKey,
    previousStorageKey: sample.replacedKey,
    contentType: "image/jpeg",
    status: "completed",
  });
  await database.collection("events").doc(eventId).collection("finalPhotographs").doc("photo").set({
    assetId: "photo",
    storageKey: sample.finalKey,
    fileSize: 11,
    fileType: "image/jpeg",
    state: "current",
  });
  await database.collection("events").doc(eventId).collection("albums").doc("primary").set({
    eventId,
    designKey: sample.albumKey,
    revision: 2,
  });
  await database.collection("events").doc(eventId).collection("albumRevisions").doc("rev1").set({
    eventId,
    key: sample.previousAlbumKey,
    revision: 1,
  });
  await database.collection("events").doc(eventId).collection("albumRevisions").doc("rev2").set({
    eventId,
    key: sample.albumKey,
    revision: 2,
  });
  await database.collection("events").doc(eventId).collection("payments").doc("paid").set({
    eventId,
    clientId,
    amount: 25000,
    receiptKey: sample.receiptKey,
  });
  await database.collection("albumProjects").doc(albumId).set({ clientId, eventId, title: "Key Verify Album" });
  await database.collection("albumProjects").doc(albumId).collection("pages").doc("page-1").set({
    imageKey: sample.pageKey,
    revision: 1,
  });
  await database.collection("clients").doc(clientId).collection("documents").doc("agreement").set({
    key: sample.documentKey,
    name: "Agreement",
    type: "agreement",
  });

  await database.collection("clients").doc(retainedClientId).collection("documents").doc("kept").set({
    key: sample.retainedDocumentKey,
    name: "Kept Agreement",
    type: "agreement",
  });
  await database.collection("events").doc(retainedEventId).collection("payments").doc("kept").set({
    eventId: retainedEventId,
    clientId: retainedClientId,
    amount: 18000,
    receiptKey: sample.retainedReceiptKey,
  });
  await database.collection("clientRecords").doc(retainedClientId).set({
    clientId: retainedClientId,
    clientName: "Retained Client",
    status: "completed",
  });

  await putBoth(sample.photoKey, "photo-bytes", PHOTO);
  await putBoth(sample.videoKey, "video-bytes-xxxx", VIDEO);
  await putBoth(sample.replacedKey, "replaced-new", PHOTO);
  await putBoth(sample.albumKey, "album-proof-2", ALBUM);
  await putBoth(sample.previousAlbumKey, "album-proof-1", ALBUM);
  await putBoth(sample.pageKey, "album-page", PAGE);
  await putBoth(sample.documentKey, "client-document", DOCUMENT);
  await putBoth(sample.profileKey, "profile-photo", PROFILE);
  await putBoth(sample.receiptKey, "payment-receipt", RECEIPT);
  await putBoth(sample.retainedDocumentKey, "kept-document", DOCUMENT);
  await putBoth(sample.retainedReceiptKey, "kept-receipt", RECEIPT);
  await putBucketObject(backupBucket, sample.deletedEventPhotoKey, "deleted-event-photo", PHOTO);
  await putBucketObject(backupBucket, sample.orphanKey, "orphan-bytes", PHOTO);
}

async function cleanupSample() {
  const database = db();
  if (!sample) return;
  await database.collection("events").doc(sample.eventId).collection("assets").doc("photo").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("assets").doc("video").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("assets").doc("replaced").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("finalPhotographs").doc("photo").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("albums").doc("primary").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("albumRevisions").doc("rev1").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("albumRevisions").doc("rev2").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).collection("payments").doc("paid").delete().catch(() => undefined);
  await database.collection("events").doc(sample.eventId).delete().catch(() => undefined);
  await database.collection("events").doc(sample.retainedEventId).collection("payments").doc("kept").delete().catch(() => undefined);
  await database.collection("albumProjects").doc(sample.albumId).collection("pages").doc("page-1").delete().catch(() => undefined);
  await database.collection("albumProjects").doc(sample.albumId).delete().catch(() => undefined);
  await database.collection("clients").doc(sample.clientId).collection("documents").doc("agreement").delete().catch(() => undefined);
  await database.collection("clients").doc(sample.clientId).delete().catch(() => undefined);
  await database.collection("clients").doc(sample.retainedClientId).collection("documents").doc("kept").delete().catch(() => undefined);
  await database.collection("clientRecords").doc(sample.retainedClientId).delete().catch(() => undefined);
}

beforeEach(async () => {
  assertIsolatedTarget();
  workDir = await mkdtemp(path.join(os.tmpdir(), "dusk-key-verify-"));
  liveBucket = path.join(workDir, "live-bucket");
  backupBucket = path.join(workDir, "backup-bucket");
  restoreBucket = path.join(workDir, "restore-bucket");
  await seedSample();
});

afterEach(async () => {
  await cleanupSample();
  if (workDir) await rm(workDir, { recursive: true, force: true });
});

describe("firestore to r2 backup key verification", () => {
  it("matches every referenced media key to backup objects with size, hash and metadata", async () => {
    const references = await collectKeyReferences(scope);
    const kinds = new Set(references.map((reference) => reference.kind));
    expect(kinds).toEqual(new Set([
      "event-asset",
      "final-photograph",
      "album-proof",
      "album-revision",
      "album-page",
      "client-document",
      "profile-photograph",
      "payment-receipt",
      "replaced-photograph",
    ]));

    const manifest = await verifyFirestoreBackupKeys({
      scope,
      liveBucket,
      backupBucket,
      manifestFile: path.join(workDir, "verification.json"),
    });
    expect(manifest.status).toBe("success");
    expect(manifest.totalReferences).toBe(references.length);
    expect(manifest.missingObjects).toEqual([]);
    expect(manifest.corruptedObjects).toEqual([]);
    expect(manifest.matchedObjects).toBeGreaterThan(0);
    expect(manifest.unreferencedObjects).toEqual([sample.deletedEventPhotoKey, sample.orphanKey].sort());

    const written = JSON.parse(await readFile(path.join(workDir, "verification.json"), "utf8")) as typeof manifest;
    expect(written.totalReferences).toBe(manifest.totalReferences);
    expect(written.matchedObjects).toBe(manifest.matchedObjects);
    expect(written.status).toBe("success");
  });

  it("reports missing objects and identifies unreferenced objects without deleting them", async () => {
    await deleteBucketObject(backupBucket, sample.videoKey);
    const missing = await verifyFirestoreBackupKeys({ scope, liveBucket, backupBucket });
    expect(missing.status).toBe("failed");
    expect(missing.missingObjects.some((item) => item.key === sample.videoKey)).toBe(true);
    expect(await objectExists(backupBucket, sample.orphanKey)).toBe(true);
    expect(missing.unreferencedObjects).toContain(sample.orphanKey);
    expect(await listMediaKeys(backupBucket)).toContain(sample.orphanKey);
  });

  it("reports corrupted backup objects", async () => {
    await corruptBackupObject(backupBucket, sample.documentKey);
    const manifest = await verifyFirestoreBackupKeys({ scope, liveBucket, backupBucket });
    expect(manifest.status).toBe("failed");
    expect(manifest.corruptedObjects).toEqual([{ key: sample.documentKey, reason: "size-or-hash-mismatch" }]);
  });

  it("restores sample objects by original key and keeps Firestore references valid", async () => {
    const photo = await getBucketObject(liveBucket, sample.photoKey);
    const document = await getBucketObject(liveBucket, sample.documentKey);
    await restoreReferencedObjects(backupBucket, restoreBucket, [sample.photoKey, sample.documentKey]);

    expect(await firestoreReferenceStillValid(`events/${sample.eventId}/assets/photo`, "key", sample.photoKey)).toBe(true);
    expect(await firestoreReferenceStillValid(`clients/${sample.clientId}/documents/agreement`, "key", sample.documentKey)).toBe(true);

    const restoredPhoto = await readRestoredObject(restoreBucket, sample.photoKey);
    const restoredDocument = await readRestoredObject(restoreBucket, sample.documentKey);
    expect(restoredPhoto.buffer.equals(photo.buffer)).toBe(true);
    expect(restoredDocument.buffer.equals(document.buffer)).toBe(true);
    expect(restoredPhoto.metadata).toEqual(PHOTO);
    expect(restoredDocument.metadata).toEqual(DOCUMENT);
  });

  it("covers deleted events, permanently deleted clients, replacements, historical revisions and retained records", async () => {
    const references = await collectKeyReferences(scope);
    expect(references.some((reference) => reference.key === sample.previousAlbumKey && reference.kind === "album-revision")).toBe(true);
    expect(references.some((reference) => reference.key === sample.albumKey && reference.kind === "album-proof")).toBe(true);
    expect(references.some((reference) => reference.key === sample.replacedKey && reference.kind === "replaced-photograph")).toBe(true);
    expect(references.some((reference) => reference.key === sample.retainedDocumentKey)).toBe(true);
    expect(references.some((reference) => reference.key === sample.retainedReceiptKey)).toBe(true);
    expect(references.some((reference) => reference.key === sample.deletedEventPhotoKey)).toBe(false);

    const manifest = await verifyFirestoreBackupKeys({ scope, liveBucket, backupBucket });
    expect(manifest.status).toBe("success");
    expect(manifest.unreferencedObjects).toContain(sample.deletedEventPhotoKey);
    expect(await objectExists(backupBucket, sample.deletedEventPhotoKey)).toBe(true);
    expect(await objectExists(backupBucket, sample.retainedDocumentKey)).toBe(true);
    expect(await objectExists(backupBucket, sample.retainedReceiptKey)).toBe(true);
    expect((await getBucketObject(backupBucket, sample.previousAlbumKey)).buffer.toString()).toBe("album-proof-1");
    expect((await getBucketObject(backupBucket, sample.replacedKey)).buffer.toString()).toBe("replaced-new");
  });
});
