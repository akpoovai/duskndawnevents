import "server-only";

import { AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "../firebase-admin";
import { getR2BucketName, r2Client } from "../r2";
import { deleteStoredObject, isMissingStorageObject } from "../r2-delete";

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

export class EventCleanupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventCleanupError";
  }
}

function storedKey(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

async function deleteRefs(refs: DocumentReference[]) {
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

export async function deleteOwnedEventData(eventId: string) {
  const eventRef = adminDb.collection("events").doc(eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) throw new EventCleanupError("Event was not found.");

  const keys = new Set<string>();
  const openUploads = new Map<string, { key: string; uploadId: string }>();

  const assets = await eventRef.collection("assets").get();
  for (const doc of assets.docs) {
    const key = storedKey(doc.data().key);
    if (key) keys.add(key);
    rememberOpenUpload(openUploads, doc.data());
  }

  const uploads = await adminDb.collection("uploadAssets").where("eventId", "==", eventId).get();
  for (const doc of uploads.docs) {
    if (String(doc.data().eventId ?? "") !== eventId) continue;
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

  const projects = await adminDb.collection("albumProjects").where("eventId", "==", eventId).get();
  for (const project of projects.docs) {
    if (String(project.data().eventId ?? "") !== eventId) continue;
    const pages = await project.ref.collection("pages").get();
    for (const page of pages.docs) {
      const key = storedKey(page.data().imageKey);
      if (key) keys.add(key);
    }
  }

  try {
    for (const upload of openUploads.values()) {
      await abortOpenUpload(upload.key, upload.uploadId);
    }
    for (const key of keys) {
      await deleteStoredObject(key);
    }
  } catch {
    throw new EventCleanupError("The event files could not be removed. The event and its records were kept.");
  }

  try {
    const ownedProjects = await adminDb.collection("albumProjects").where("eventId", "==", eventId).get();
    const projectIds: string[] = [];
    for (const project of ownedProjects.docs) {
      if (String(project.data().eventId ?? "") !== eventId) continue;
      projectIds.push(project.id);
      const pages = await project.ref.collection("pages").listDocuments();
      await deleteRefs(pages);
      await project.ref.delete();
    }

    const jobs = await adminDb.collection("downloadJobs").where("eventId", "==", eventId).get();
    await deleteRefs(jobs.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

    const uploadRows = await adminDb.collection("uploadAssets").where("eventId", "==", eventId).get();
    await deleteRefs(uploadRows.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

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
    for (const projectId of projectIds) {
      const portalForProject = await adminDb.collection("clientPortalNotifications").where("albumId", "==", projectId).get();
      await deleteRefs(portalForProject.docs.filter((doc) => String(doc.data().albumId ?? "") === projectId).map((doc) => doc.ref));
    }

    for (const name of REMOVED_SUBCOLLECTIONS) {
      await deleteRefs(await eventRef.collection(name).listDocuments());
    }

    await eventRef.delete();
  } catch {
    throw new EventCleanupError("Event cleanup did not finish. The event was kept so it can be deleted again.");
  }
}
