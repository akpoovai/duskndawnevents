import "server-only";

import { AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import type { DocumentReference } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../firebase-admin";
import { PlatformError, requireOwner } from "../platform";
import { getR2BucketName, r2Client } from "../r2";
import { deleteStoredObject, isMissingStorageObject } from "../r2-delete";
import { CLIENT_RECORD_STATUSES, type ClientRecordStatus, saveClientRecordFromProfile } from "./client-records";
import { purgeStaffNotes } from "./client-staff-notes";
import { listSubGalleries } from "./sub-galleries";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const STORAGE_KEPT = "The client files could not be removed. The client and its records were kept.";
const CLEANUP_KEPT = "Client cleanup did not finish. The client was kept so it can be deleted again.";

const REMOVED_SUBCOLLECTIONS = [
  "assets",
  "selections",
  "favourites",
  "subGalleries",
  "members",
  "downloadHistory",
  "albums",
  "albumRevisions",
  "uploadIdempotency",
  "finalPhotographs",
] as const;

type EventRow = { id: string; clientId: string; date?: string };

function storedKey(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isMissingAuthUser(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "auth/user-not-found";
}

async function deleteRefs(refs: readonly DocumentReference[]) {
  for (let index = 0; index < refs.length; index += 100) {
    await Promise.all(refs.slice(index, index + 100).map((ref) => ref.delete()));
  }
}

async function abortOpenUpload(key: string, uploadId: string) {
  try {
    await r2Client.send(
      new AbortMultipartUploadCommand({
        Bucket: getR2BucketName(),
        Key: key,
        UploadId: uploadId,
      }),
    );
  } catch (error) {
    if (isMissingStorageObject(error)) return;
    const name = error && typeof error === "object" && "name" in error ? String((error as { name?: unknown }).name ?? "") : "";
    if (name === "NoSuchUpload") return;
    throw error;
  }
}

function rememberOpenUpload(target: Map<string, { key: string; uploadId: string }>, data: FirebaseFirestore.DocumentData) {
  const key = storedKey(data.key);
  const uploadId = data.uploadId;
  if (!key || data.status === "completed" || typeof uploadId !== "string" || !uploadId) return;
  target.set(`${key}\n${uploadId}`, { key, uploadId });
}

async function listClientEvents(clientId: string): Promise<EventRow[]> {
  const snapshot = await adminDb.collection("events").where("clientId", "==", clientId).get();
  return snapshot.docs
    .filter((doc) => String(doc.data().clientId ?? "") === clientId)
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        clientId,
        date: data.date ? String(data.date) : undefined,
      };
    });
}

async function assertEventOwnedByClient(eventId: string, clientId: string) {
  const snap = await adminDb.collection("events").doc(eventId).get();
  if (!snap.exists || String(snap.data()?.clientId ?? "") !== clientId) {
    throw new PlatformError(403, "Event does not belong to this client.");
  }
}

async function deriveWeddingDate(clientId: string, events: EventRow[]) {
  const dates: string[] = [];
  for (const event of events) {
    if (event.date) dates.push(event.date);
    const folders = await listSubGalleries(event.id, { ensureDefault: false });
    for (const folder of folders) {
      if (folder.date) dates.push(folder.date);
    }
  }
  dates.sort();
  return dates[0] ?? events[0]?.date ?? "";
}

async function storagePlan(clientId: string, events: EventRow[], profilePhotoKey: string) {
  const keys = new Set<string>();
  const openUploads = new Map<string, { key: string; uploadId: string }>();
  const photoKey = storedKey(profilePhotoKey);
  if (photoKey) keys.add(photoKey);

  for (const event of events) {
    await assertEventOwnedByClient(event.id, clientId);
    const eventRef = adminDb.collection("events").doc(event.id);

    const assets = await eventRef.collection("assets").get();
    for (const doc of assets.docs) {
      const key = storedKey(doc.data().key);
      if (key) keys.add(key);
      rememberOpenUpload(openUploads, doc.data());
    }

    const albums = await eventRef.collection("albums").get();
    for (const doc of albums.docs) {
      const key = storedKey(doc.data().designKey);
      if (key) keys.add(key);
    }

    const revisions = await eventRef.collection("albumRevisions").get();
    for (const doc of revisions.docs) {
      const key = storedKey(doc.data().key);
      if (key) keys.add(key);
    }

    const uploads = await adminDb.collection("uploadAssets").where("eventId", "==", event.id).get();
    for (const doc of uploads.docs) {
      if (String(doc.data().eventId ?? "") !== event.id) continue;
      const key = storedKey(doc.data().key);
      if (key) keys.add(key);
      rememberOpenUpload(openUploads, doc.data());
    }
  }

  const projects = await adminDb.collection("albumProjects").where("clientId", "==", clientId).get();
  for (const project of projects.docs) {
    if (String(project.data().clientId ?? "") !== clientId) continue;
    const pages = await project.ref.collection("pages").get();
    for (const page of pages.docs) {
      const key = storedKey(page.data().imageKey);
      if (key) keys.add(key);
    }
  }

  return { keys, openUploads };
}

async function removeOperationalRecords(clientId: string, events: EventRow[]) {
  const projects = await adminDb.collection("albumProjects").where("clientId", "==", clientId).get();
  const projectIds: string[] = [];
  for (const project of projects.docs) {
    if (String(project.data().clientId ?? "") !== clientId) continue;
    projectIds.push(project.id);
    await deleteRefs(await project.ref.collection("pages").listDocuments());
    await project.ref.delete();
  }

  await purgeStaffNotes(clientId);
  const communications = await adminDb.collection("clients").doc(clientId).collection("communications").listDocuments();
  await deleteRefs(communications);

  const portalForClient = await adminDb.collection("clientPortalNotifications").where("clientId", "==", clientId).get();
  await deleteRefs(portalForClient.docs.filter((doc) => String(doc.data().clientId ?? "") === clientId).map((doc) => doc.ref));

  for (const event of events) {
    await assertEventOwnedByClient(event.id, clientId);
    const eventRef = adminDb.collection("events").doc(event.id);
    const eventId = event.id;

    const jobs = await adminDb.collection("downloadJobs").where("eventId", "==", eventId).get();
    await deleteRefs(jobs.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

    const uploads = await adminDb.collection("uploadAssets").where("eventId", "==", eventId).get();
    await deleteRefs(uploads.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

    const notices = await adminDb.collection("adminNotifications").where("eventId", "==", eventId).get();
    await deleteRefs(notices.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

    const reminderNotices = await adminDb.collection("adminNotifications").where("reminderId", "==", eventId).get();
    const eventPath = `/events/${eventId}`;
    await deleteRefs(
      reminderNotices.docs
        .filter((doc) => String(doc.data().eventId ?? "") === eventId || String(doc.data().href ?? "").includes(eventPath))
        .map((doc) => doc.ref),
    );

    const portalForEvent = await adminDb.collection("clientPortalNotifications").where("albumId", "==", eventId).get();
    await deleteRefs(portalForEvent.docs.filter((doc) => String(doc.data().albumId ?? "") === eventId).map((doc) => doc.ref));

    for (const name of REMOVED_SUBCOLLECTIONS) {
      await deleteRefs(await eventRef.collection(name).listDocuments());
    }
    await eventRef.delete();
  }

  for (const projectId of projectIds) {
    const portalForProject = await adminDb.collection("clientPortalNotifications").where("albumId", "==", projectId).get();
    await deleteRefs(portalForProject.docs.filter((doc) => String(doc.data().albumId ?? "") === projectId).map((doc) => doc.ref));
  }
}

export async function permanentlyDeleteClient(request: Request, clientId: string, body: unknown) {
  const staff = await requireOwner(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  if (!body || typeof body !== "object") throw new PlatformError(400, "Deletion confirmation is required.");
  const record = body as { confirmName?: unknown; recordStatus?: unknown };
  const confirmName = String(record.confirmName ?? "").trim();
  const recordStatus = CLIENT_RECORD_STATUSES.includes(record.recordStatus as ClientRecordStatus)
    ? (record.recordStatus as ClientRecordStatus)
    : "completed";

  const clientSnap = await adminDb.collection("clients").doc(clientId).get();
  if (!clientSnap.exists) throw new PlatformError(404, "Client was not found.");
  const profile = clientSnap.data() ?? {};
  const clientName = String(profile.name ?? "");
  if (!confirmName || confirmName.toLowerCase() !== clientName.toLowerCase()) {
    throw new PlatformError(400, "Type the client name exactly to confirm permanent deletion.");
  }

  try {
    await adminAuth.updateUser(clientId, { disabled: true });
  } catch (error) {
    if (!isMissingAuthUser(error)) {
      throw new PlatformError(500, "Could not disable the client account. Deletion was not started.");
    }
  }

  const events = await listClientEvents(clientId);
  const weddingDate = await deriveWeddingDate(clientId, events);
  const plan = await storagePlan(clientId, events, storedKey(profile.profilePhotoKey));

  try {
    for (const upload of plan.openUploads.values()) {
      await abortOpenUpload(upload.key, upload.uploadId);
    }
    for (const key of plan.keys) {
      await deleteStoredObject(key);
    }
  } catch {
    await adminDb.collection("deletionLogs").add({
      clientId,
      clientName,
      actorUid: staff.uid,
      phase: "storage_failed",
      createdAt: Date.now(),
    }).catch(() => undefined);
    throw new PlatformError(503, STORAGE_KEPT);
  }

  try {
    await removeOperationalRecords(clientId, events);
  } catch {
    throw new PlatformError(503, CLEANUP_KEPT);
  }

  const saved = await saveClientRecordFromProfile({
    clientId,
    clientName,
    brideName: String(profile.brideName ?? ""),
    groomName: String(profile.groomName ?? ""),
    email: String(profile.email ?? ""),
    phone: String(profile.phone ?? ""),
    weddingDate,
    status: recordStatus,
  });

  await adminDb.collection("deletionLogs").add({
    clientId,
    clientName,
    actorUid: staff.uid,
    recordId: saved.id,
    phase: "completed",
    createdAt: Date.now(),
  });
  await adminDb.collection("users").doc(clientId).delete();
  try {
    await adminAuth.deleteUser(clientId);
  } catch (error) {
    if (!isMissingAuthUser(error)) throw new PlatformError(503, CLEANUP_KEPT);
  }
  await adminDb.collection("clients").doc(clientId).delete();

  return {
    success: true,
    partial: false,
    recordId: saved.id,
    deletedEvents: events.length,
    errors: [] as string[],
    message: "Client permanently deleted. The client record, payments, activity, and documents were kept.",
  };
}
