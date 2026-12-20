import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import {
  BackupInterruptedError,
  deleteLiveObject,
  exportAuthSample,
  exportFirestoreSample,
  fileExists,
  incompleteMarkerFile,
  putLiveObject,
  readManifest,
  readObject,
  readVersion,
  recoverObject,
  restoreAuthDataset,
  restoreFirestoreDataset,
  runLocalBackup,
  sha256,
  successManifestFile,
  successfulManifestExists,
  type BackupRoots,
} from "../../scripts/local-backup/simulate";
import { assertIsolatedTarget, createPortalUser, deletePortalUser } from "../support/isolated";

const DATE = "2026-12-19";
const stamp = `bk${Date.now()}`;

type Sample = {
  ownerId: string;
  staffId: string;
  clientId: string;
  inactiveId: string;
  eventId: string;
  assetId: string;
  albumId: string;
  pageId: string;
  documentId: string;
  photoKey: string;
  videoKey: string;
  albumKey: string;
  pageKey: string;
  documentKey: string;
};

let roots: BackupRoots;
let sample: Sample;
const createdUsers: string[] = [];

function db() {
  assertIsolatedTarget();
  return getFirestore(createAdminApp());
}

function auth() {
  assertIsolatedTarget();
  return getAuth(createAdminApp());
}

async function seedSample(): Promise<Sample> {
  const ownerId = await createPortalUser({ email: `backup-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Backup Owner" });
  const staffId = await createPortalUser({ email: `backup-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Backup Staff" });
  const clientId = await createPortalUser({ email: `backup-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Backup Client" });
  const inactiveId = await createPortalUser({ email: `backup-inactive-${stamp}@dusk-dawn-test.example`, role: "client", name: "Backup Inactive" });
  createdUsers.push(ownerId, staffId, clientId, inactiveId);

  await db().collection("users").doc(inactiveId).set({ status: "inactive" }, { merge: true });
  await db().collection("clients").doc(inactiveId).set({ status: "inactive" }, { merge: true });
  await auth().updateUser(inactiveId, { disabled: true });

  const eventId = `event${stamp}`;
  const assetId = `aaaaaaaa-bbbb-4ccc-8ddd-${stamp.slice(-12).padStart(12, "0")}`;
  const albumId = `album${stamp}`;
  const pageId = `page${stamp}`;
  const documentId = `doc${stamp}`;
  const photoKey = `events/${eventId}/originals/${assetId}.jpg`;
  const videoKey = `events/${eventId}/originals/${assetId}.mp4`;
  const albumKey = `events/${eventId}/albums/primary-rev1.pdf`;
  const pageKey = `album-projects/${albumId}/pages/${pageId}-v1.jpg`;
  const documentKey = `clients/${clientId}/documents/${documentId}.pdf`;

  await db().collection("events").doc(eventId).set({
    clientId,
    name: "Backup Wedding",
    selectionsLocked: true,
    selectionCount: 1,
    createdAt: 1_700_000_000_000,
  });
  await db().collection("events").doc(eventId).collection("assets").doc(assetId).set({
    key: photoKey,
    status: "completed",
    contentType: "image/jpeg",
    size: 12,
    createdAt: 1_700_000_000_100,
  });
  await db().collection("events").doc(eventId).collection("selections").doc(assetId).set({
    clientId,
    selectedAt: 1_700_000_000_200,
  });
  await db().collection("events").doc(eventId).collection("payments").doc(`pay${stamp}`).set({
    clientId,
    eventId,
    amount: 25000,
    receiptNumber: `DD-${stamp}`,
    paidAt: 1_700_000_000_300,
  });
  await db().collection("events").doc(eventId).collection("members").doc(staffId).set({
    role: "editor",
    createdAt: 1_700_000_000_400,
  });
  await db().collection("albumProjects").doc(albumId).set({
    clientId,
    eventId,
    title: "Backup Album",
    reviewStatus: "finally_approved",
  });
  await db().collection("albumProjects").doc(albumId).collection("pages").doc(pageId).set({
    imageKey: pageKey,
    pageStatus: "approved",
    revision: 1,
  });
  await db().collection("clients").doc(clientId).collection("documents").doc(documentId).set({
    key: documentKey,
    name: "Agreement",
    type: "agreement",
  });
  await db().collection("uploadAssets").doc(assetId).set({ eventId, uid: ownerId, createdAt: 1_700_000_000_100 });

  await putLiveObject(roots.liveDir, photoKey, "photo-bytes");
  await putLiveObject(roots.liveDir, videoKey, "video-bytes-longer");
  await putLiveObject(roots.liveDir, albumKey, "album-proof");
  await putLiveObject(roots.liveDir, pageKey, "album-page");
  await putLiveObject(roots.liveDir, documentKey, "client-document");

  return { ownerId, staffId, clientId, inactiveId, eventId, assetId, albumId, pageId, documentId, photoKey, videoKey, albumKey, pageKey, documentKey };
}

function documentPaths(current: Sample) {
  return [
    `users/${current.ownerId}`,
    `users/${current.staffId}`,
    `users/${current.clientId}`,
    `users/${current.inactiveId}`,
    `clients/${current.clientId}`,
    `clients/${current.inactiveId}`,
    `events/${current.eventId}`,
    `albumProjects/${current.albumId}`,
    `uploadAssets/${current.assetId}`,
  ];
}

function authUids(current: Sample) {
  return [current.ownerId, current.staffId, current.clientId, current.inactiveId];
}

beforeEach(async () => {
  assertIsolatedTarget();
  const workDir = await mkdtemp(path.join(os.tmpdir(), "dusk-backup-sim-"));
  roots = {
    workDir,
    liveDir: path.join(workDir, "live"),
    backupDir: path.join(workDir, "backup"),
    restoreDir: path.join(workDir, "restore"),
  };
  sample = await seedSample();
});

afterEach(async () => {
  const database = db();
  if (sample) {
    await database.collection("events").doc(sample.eventId).collection("assets").doc(sample.assetId).delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("selections").doc(sample.assetId).delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("payments").doc(`pay${stamp}`).delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).collection("members").doc(sample.staffId).delete().catch(() => undefined);
    await database.collection("events").doc(sample.eventId).delete().catch(() => undefined);
    await database.collection("albumProjects").doc(sample.albumId).collection("pages").doc(sample.pageId).delete().catch(() => undefined);
    await database.collection("albumProjects").doc(sample.albumId).delete().catch(() => undefined);
    await database.collection("clients").doc(sample.clientId).collection("documents").doc(sample.documentId).delete().catch(() => undefined);
    await database.collection("uploadAssets").doc(sample.assetId).delete().catch(() => undefined);
  }
  await Promise.all(createdUsers.splice(0).map((uid) => deletePortalUser(uid)));
  if (roots?.workDir) await rm(roots.workDir, { recursive: true, force: true });
});

describe("local backup simulation", () => {
  it("exports Firestore collections and nested subcollections with original IDs", async () => {
    const docs = await exportFirestoreSample(documentPaths(sample));
    const paths = docs.map((doc) => doc.path);
    expect(paths).toContain(`events/${sample.eventId}`);
    expect(paths).toContain(`events/${sample.eventId}/assets/${sample.assetId}`);
    expect(paths).toContain(`events/${sample.eventId}/selections/${sample.assetId}`);
    expect(paths).toContain(`events/${sample.eventId}/payments/pay${stamp}`);
    expect(paths).toContain(`albumProjects/${sample.albumId}/pages/${sample.pageId}`);
    expect(paths).toContain(`clients/${sample.clientId}/documents/${sample.documentId}`);
    expect(docs.find((doc) => doc.path === `events/${sample.eventId}`)?.id).toBe(sample.eventId);
    expect(docs.find((doc) => doc.path === `events/${sample.eventId}/assets/${sample.assetId}`)?.data.key).toBe(sample.photoKey);
    expect(docs.find((doc) => doc.path === `events/${sample.eventId}`)?.data.clientId).toBe(sample.clientId);
  });

  it("exports Owner, Staff and Client accounts with UIDs, roles and disabled status", async () => {
    const users = await exportAuthSample(authUids(sample));
    expect(users).toHaveLength(4);
    expect(users.find((user) => user.uid === sample.ownerId)).toMatchObject({ role: "owner", status: "active", disabled: false });
    expect(users.find((user) => user.uid === sample.staffId)).toMatchObject({ role: "staff", status: "active", disabled: false });
    expect(users.find((user) => user.uid === sample.clientId)).toMatchObject({ role: "client", status: "active", disabled: false });
    expect(users.find((user) => user.uid === sample.inactiveId)).toMatchObject({ role: "client", status: "inactive", disabled: true });
  });

  it("backs up media, restores into a separate dataset, and writes a complete manifest", async () => {
    const manifest = await runLocalBackup(roots, {
      date: DATE,
      documentPaths: documentPaths(sample),
      authUids: authUids(sample),
    });

    expect(manifest.status).toBe("success");
    expect(manifest.components).toEqual({ firestore: true, auth: true, r2: true, manifest: true });
    expect(manifest.auth.userCount).toBe(4);
    expect(manifest.auth.roles).toMatchObject({ owner: 1, staff: 1, client: 2 });
    expect(manifest.r2.objectCount).toBe(5);
    expect(manifest.firestore.collections.events).toBe(1);
    expect(manifest.firestore.collections["events/assets"]).toBe(1);
    expect(manifest.firestore.collections["albumProjects/pages"]).toBe(1);
    expect(manifest.firestore.collections["clients/documents"]).toBe(1);

    for (const key of [sample.photoKey, sample.videoKey, sample.albumKey, sample.pageKey, sample.documentKey]) {
      const live = await readObject(roots.liveDir, key);
      const backup = await readObject(roots.backupDir, key);
      expect(backup.equals(live)).toBe(true);
      expect(manifest.r2.objects.find((item) => item.key === key)).toMatchObject({
        size: live.length,
        sha256: sha256(live),
      });
    }

    const restoredDocs = await restoreFirestoreDataset(roots.backupDir, roots.restoreDir, DATE);
    const restoredUsers = await restoreAuthDataset(roots.backupDir, roots.restoreDir, DATE);
    expect(restoredDocs.get(`events/${sample.eventId}`)?.data.clientId).toBe(sample.clientId);
    expect(restoredDocs.get(`clients/${sample.clientId}`)?.id).toBe(sample.clientId);
    expect(restoredUsers.get(sample.clientId)?.uid).toBe(restoredDocs.get(`users/${sample.clientId}`)?.id);
    expect(restoredUsers.get(sample.inactiveId)?.disabled).toBe(true);
    expect(restoredDocs.get(`users/${sample.inactiveId}`)?.data.status).toBe("inactive");
    expect(await fileExists(path.join(roots.restoreDir, "firestore", `events/${sample.eventId}.json`))).toBe(true);
  });

  it("recovers a deleted live photograph from backup", async () => {
    await runLocalBackup(roots, { date: DATE, documentPaths: documentPaths(sample), authUids: authUids(sample) });
    const original = await readObject(roots.liveDir, sample.photoKey);
    await deleteLiveObject(roots.liveDir, sample.photoKey);
    await expect(readObject(roots.liveDir, sample.photoKey)).rejects.toMatchObject({ code: "ENOENT" });
    const recovered = await recoverObject(roots.backupDir, roots.liveDir, sample.photoKey);
    expect(recovered.sha256).toBe(sha256(original));
    expect((await readObject(roots.liveDir, sample.photoKey)).equals(original)).toBe(true);
  });

  it("preserves the previous photograph version after a same-key replacement", async () => {
    await runLocalBackup(roots, { date: DATE, documentPaths: documentPaths(sample), authUids: authUids(sample) });
    const previous = await readObject(roots.liveDir, sample.photoKey);
    await putLiveObject(roots.liveDir, sample.photoKey, "replacement-photo");
    await runLocalBackup(roots, { date: DATE, documentPaths: documentPaths(sample), authUids: authUids(sample) });
    const version = await readVersion(roots.backupDir, DATE, sample.photoKey);
    expect(version.sha256).toBe(sha256(previous));
    expect((await readObject(roots.backupDir, sample.photoKey)).toString()).toBe("replacement-photo");
  });

  it("interrupts safely, never marks the backup successful, and resumes", async () => {
    await expect(
      runLocalBackup(roots, {
        date: DATE,
        documentPaths: documentPaths(sample),
        authUids: authUids(sample),
        interruptAfterObjects: 2,
      }),
    ).rejects.toBeInstanceOf(BackupInterruptedError);

    expect(await successfulManifestExists(roots.backupDir, DATE)).toBe(false);
    expect(await fileExists(successManifestFile(roots.backupDir, DATE))).toBe(false);
    expect(await fileExists(incompleteMarkerFile(roots.backupDir, DATE))).toBe(true);
    await expect(restoreFirestoreDataset(roots.backupDir, roots.restoreDir, DATE)).rejects.toThrow("incomplete backup");

    const resumed = await runLocalBackup(roots, {
      date: DATE,
      documentPaths: documentPaths(sample),
      authUids: authUids(sample),
      resume: true,
    });
    expect(resumed.status).toBe("success");
    expect(resumed.r2.objectCount).toBe(5);
    expect(await successfulManifestExists(roots.backupDir, DATE)).toBe(true);
    const manifest = await readManifest(roots.backupDir, DATE);
    expect(manifest.components.manifest).toBe(true);
    expect(await fileExists(incompleteMarkerFile(roots.backupDir, DATE))).toBe(false);
  });
});
