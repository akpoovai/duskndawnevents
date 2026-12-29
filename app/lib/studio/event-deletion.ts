import "server-only";

import { AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import { adminDb } from "../firebase-admin";
import { getR2BucketName, r2Client } from "../r2";
import { deleteStoredObjects, isMissingStorageObject } from "../r2-delete";
import { bulkDeleteDocumentRefs, deleteCollectionByListing } from "./firestore-bulk-delete";
import { buildEventDeletionPlan, type EventDeletionPlan } from "./event-deletion-plan";

const REMOVED_SUBCOLLECTIONS = [
  "assets",
  "selections",
  "favourites",
  "subGalleries",
  "members",
  "downloadHistory",
  "downloadApprovals",
  "albums",
  "albumRevisions",
  "uploadIdempotency",
  "finalPhotographs",
] as const;

const MULTIPART_ABORT_CONCURRENCY = 12;

export class EventCleanupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventCleanupError";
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

export async function abortOpenMultipartUploads(uploads: EventDeletionPlan["openUploads"]) {
  for (let index = 0; index < uploads.length; index += MULTIPART_ABORT_CONCURRENCY) {
    const slice = uploads.slice(index, index + MULTIPART_ABORT_CONCURRENCY);
    await Promise.all(slice.map((upload) => abortOpenUpload(upload.key, upload.uploadId)));
  }
}

export type StorageDeletionProgress = {
  total: number;
  deleted: number;
  failedKeys: string[];
};

/**
 * Removes R2 objects for an event. Returns failed keys (empty when fully successful).
 */
export async function deleteEventStorageKeys(
  keys: readonly string[],
  openUploads: EventDeletionPlan["openUploads"],
): Promise<StorageDeletionProgress> {
  await abortOpenMultipartUploads(openUploads);
  const unique = [...new Set(keys)];
  if (!unique.length) return { total: 0, deleted: 0, failedKeys: [] };

  const result = await deleteStoredObjects(unique);
  const removed = result.deleted + result.missing;
  const failedKeys = result.failed.map((entry) => entry.key);
  if (failedKeys.length) {
    throw new EventCleanupError("The event files could not be removed. The event and its records were kept.");
  }
  return { total: unique.length, deleted: removed, failedKeys };
}

export async function deleteOwnedEventFirestore(eventId: string, plan: EventDeletionPlan) {
  const eventRef = adminDb.collection("events").doc(eventId);

  for (const project of plan.albumProjects) {
    await bulkDeleteDocumentRefs(project.pageRefs);
    await project.projectRef.delete();
  }

  const jobs = await adminDb.collection("downloadJobs").where("eventId", "==", eventId).get();
  await bulkDeleteDocumentRefs(jobs.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

  const uploadRows = await adminDb.collection("uploadAssets").where("eventId", "==", eventId).get();
  await bulkDeleteDocumentRefs(uploadRows.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

  const notices = await adminDb.collection("adminNotifications").where("eventId", "==", eventId).get();
  await bulkDeleteDocumentRefs(notices.docs.filter((doc) => String(doc.data().eventId ?? "") === eventId).map((doc) => doc.ref));

  const reminderNotices = await adminDb.collection("adminNotifications").where("reminderId", "==", eventId).get();
  const eventPath = `/events/${eventId}`;
  await bulkDeleteDocumentRefs(
    reminderNotices.docs
      .filter((doc) => String(doc.data().eventId ?? "") === eventId || String(doc.data().href ?? "").includes(eventPath))
      .map((doc) => doc.ref),
  );

  const portalForEvent = await adminDb.collection("clientPortalNotifications").where("albumId", "==", eventId).get();
  await bulkDeleteDocumentRefs(portalForEvent.docs.filter((doc) => String(doc.data().albumId ?? "") === eventId).map((doc) => doc.ref));

  for (const project of plan.albumProjects) {
    const portalForProject = await adminDb.collection("clientPortalNotifications").where("albumId", "==", project.projectRef.id).get();
    await bulkDeleteDocumentRefs(portalForProject.docs.filter((doc) => String(doc.data().albumId ?? "") === project.projectRef.id).map((doc) => doc.ref));
  }

  for (const name of REMOVED_SUBCOLLECTIONS) {
    await deleteCollectionByListing(eventRef.collection(name));
  }

  await eventRef.delete();
}

export async function deleteOwnedEventData(eventId: string) {
  const plan = await buildEventDeletionPlan(eventId);
  if (!plan.eventExists) throw new EventCleanupError("Event was not found.");

  try {
    const progress = await deleteEventStorageKeys(plan.storageKeys, plan.openUploads);
    if (progress.failedKeys.length) {
      throw new EventCleanupError("The event files could not be removed. The event and its records were kept.");
    }
  } catch (error) {
    if (error instanceof EventCleanupError) throw error;
    throw new EventCleanupError("The event files could not be removed. The event and its records were kept.");
  }

  try {
    await deleteOwnedEventFirestore(eventId, plan);
  } catch {
    throw new EventCleanupError("Event cleanup did not finish. The event was kept so it can be deleted again.");
  }
}