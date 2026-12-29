import "server-only";

import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "../firebase-admin";
import { deleteStoredObjects } from "../r2-delete";
import { bulkDeleteDocumentRefs } from "./firestore-bulk-delete";
import { buildEventDeletionPlan, type EventDeletionPlan } from "./event-deletion-plan";
import { deleteOwnedEventFirestore, EventCleanupError } from "./event-deletion";
import { removeExclusiveClientLoginAfterLastGallery, remainingClientGalleries } from "./gallery-permanent-delete";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const JOB_COLLECTION = "galleryDeletionJobs";
const KEY_BATCH_COLLECTION = "keyBatches";

/** Galleries with more objects than this use a resumable job (polled from the admin UI). */
export const GALLERY_DELETION_SYNC_MAX_OBJECTS = 80;
/** R2 objects deleted per job advance request. */
export const GALLERY_DELETION_OBJECTS_PER_TICK = 1000;
const KEYS_PER_BATCH_DOC = 400;

export type GalleryDeletionJobPhase = "storage" | "firestore" | "client_login" | "completed" | "failed";
export type GalleryDeletionJobStatus = "running" | "failed" | "completed";

export type GalleryDeletionJobDoc = {
  eventId: string;
  clientId: string;
  createdBy: string;
  sharedAccount: boolean;
  remainingGalleries: number;
  status: GalleryDeletionJobStatus;
  phase: GalleryDeletionJobPhase;
  totalFiles: number;
  deletedFiles: number;
  storageBatchCount: number;
  nextStorageBatch: number;
  failedKeys: string[];
  multipartAborted: boolean;
  error: string | null;
  resultMessage: string | null;
  createdAt: number;
  updatedAt: number;
};

export type GalleryDeletionJobProgress = {
  async: true;
  jobId: string;
  eventId: string;
  clientId: string;
  status: GalleryDeletionJobStatus;
  phase: GalleryDeletionJobPhase;
  totalFiles: number;
  deletedFiles: number;
  error: string | null;
  done: boolean;
  result?: GalleryPermanentDeletePayload;
};

export type GalleryPermanentDeletePayload = {
  deleted: true;
  eventId: string;
  clientId: string;
  sharedAccount: boolean;
  authDeleted: boolean;
  remainingGalleries: number;
  message?: string;
};

export type GalleryDeletionStartResult =
  | ({ async: false } & GalleryPermanentDeletePayload)
  | GalleryDeletionJobProgress;

function jobRef(jobId: string) {
  return adminDb.collection(JOB_COLLECTION).doc(jobId);
}

function keyBatchRef(jobId: string, index: number) {
  return jobRef(jobId).collection(KEY_BATCH_COLLECTION).doc(String(index));
}

async function writeKeyBatches(jobId: string, keys: string[]) {
  const batches: Promise<unknown>[] = [];
  for (let index = 0, batch = 0; index < keys.length; index += KEYS_PER_BATCH_DOC, batch += 1) {
    batches.push(
      keyBatchRef(jobId, batch).set({
        index: batch,
        keys: keys.slice(index, index + KEYS_PER_BATCH_DOC),
      }),
    );
  }
  await Promise.all(batches);
  return Math.ceil(keys.length / KEYS_PER_BATCH_DOC) || 0;
}

async function loadPlanSnapshot(jobId: string): Promise<EventDeletionPlan | null> {
  const snap = await jobRef(jobId).collection("plan").doc("snapshot").get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  const eventId = String(data.eventId ?? "");
  const storageKeys = Array.isArray(data.storageKeys) ? data.storageKeys.map(String) : [];
  const openUploads = Array.isArray(data.openUploads) ? (data.openUploads as EventDeletionPlan["openUploads"]) : [];
  const albumProjects = Array.isArray(data.albumProjects)
    ? (data.albumProjects as { projectId: string; pageIds: string[] }[]).map((entry) => ({
        projectRef: adminDb.collection("albumProjects").doc(entry.projectId),
        pageRefs: entry.pageIds.map((pageId) => adminDb.collection("albumProjects").doc(entry.projectId).collection("pages").doc(pageId)),
      }))
    : [];
  return { eventId, storageKeys, openUploads, albumProjects, eventExists: true };
}

async function persistPlanSnapshot(jobId: string, plan: EventDeletionPlan) {
  await jobRef(jobId)
    .collection("plan")
    .doc("snapshot")
    .set({
      eventId: plan.eventId,
      storageKeys: plan.storageKeys,
      openUploads: plan.openUploads,
      albumProjects: plan.albumProjects.map((entry) => ({
        projectId: entry.projectRef.id,
        pageIds: entry.pageRefs.map((ref) => ref.id),
      })),
    });
}

function progressFromJob(jobId: string, job: GalleryDeletionJobDoc, result?: GalleryPermanentDeletePayload): GalleryDeletionJobProgress {
  return {
    async: true,
    jobId,
    eventId: job.eventId,
    clientId: job.clientId,
    status: job.status,
    phase: job.phase,
    totalFiles: job.totalFiles,
    deletedFiles: job.deletedFiles,
    error: job.error,
    done: job.status === "completed",
    ...(result ? { result } : {}),
  };
}

async function activeJobForEvent(eventId: string) {
  const snap = await adminDb.collection(JOB_COLLECTION).where("eventId", "==", eventId).where("status", "==", "running").limit(1).get();
  if (snap.empty) return null;
  return { id: snap.docs[0].id, data: snap.docs[0].data() as GalleryDeletionJobDoc };
}

export async function runGalleryDeletionSync(eventId: string, uid: string): Promise<GalleryPermanentDeletePayload> {
  if (!ID_PATTERN.test(eventId)) throw new EventCleanupError("Event was not found.");

  const eventSnap = await adminDb.collection("events").doc(eventId).get();
  if (!eventSnap.exists) throw new EventCleanupError("Event was not found.");
  const clientId = String(eventSnap.data()?.clientId ?? "");
  if (!ID_PATTERN.test(clientId)) throw new EventCleanupError("Event was not found.");

  const siblings = await remainingClientGalleries(clientId, eventId);
  const sharedAccount = siblings.length > 0;
  const plan = await buildEventDeletionPlan(eventId);

  const { deleteEventStorageKeys } = await import("./event-deletion");
  await deleteEventStorageKeys(plan.storageKeys, plan.openUploads);
  await deleteOwnedEventFirestore(eventId, plan);

  let authDeleted = false;
  if (!sharedAccount) {
    await removeExclusiveClientLoginAfterLastGallery(clientId);
    authDeleted = true;
  }

  return {
    deleted: true,
    eventId,
    clientId,
    sharedAccount,
    authDeleted,
    remainingGalleries: siblings.length,
    message: sharedAccount
      ? "Gallery deleted. This client account is shared with other galleries, so the portal login was kept."
      : "Gallery deleted. The client's portal login was removed because no galleries remain.",
  };
}

export async function startGalleryDeletionJob(eventId: string, uid: string): Promise<GalleryDeletionStartResult> {
  const existing = await activeJobForEvent(eventId);
  if (existing) {
    return progressFromJob(existing.id, existing.data);
  }

  if (!ID_PATTERN.test(eventId)) throw new EventCleanupError("Event was not found.");
  const eventSnap = await adminDb.collection("events").doc(eventId).get();
  if (!eventSnap.exists) throw new EventCleanupError("Event was not found.");
  const clientId = String(eventSnap.data()?.clientId ?? "");
  if (!ID_PATTERN.test(clientId)) throw new EventCleanupError("Event was not found.");

  const siblings = await remainingClientGalleries(clientId, eventId);
  const sharedAccount = siblings.length > 0;
  const plan = await buildEventDeletionPlan(eventId);
  const totalFiles = plan.storageKeys.length;

  if (totalFiles <= GALLERY_DELETION_SYNC_MAX_OBJECTS) {
    return { async: false, ...(await runGalleryDeletionSync(eventId, uid)) };
  }

  const jobId = crypto.randomUUID();
  const now = Date.now();
  const storageBatchCount = await writeKeyBatches(jobId, plan.storageKeys);
  await persistPlanSnapshot(jobId, plan);

  const job: GalleryDeletionJobDoc = {
    eventId,
    clientId,
    createdBy: uid,
    sharedAccount,
    remainingGalleries: siblings.length,
    status: "running",
    phase: "storage",
    totalFiles,
    deletedFiles: 0,
    storageBatchCount,
    nextStorageBatch: 0,
    failedKeys: [],
    multipartAborted: false,
    error: null,
    resultMessage: null,
    createdAt: now,
    updatedAt: now,
  };

  await jobRef(jobId).set(job);
  return progressFromJob(jobId, job);
}

async function deleteKeysChunk(keys: string[]) {
  if (!keys.length) return { failed: [] as string[] };
  const outcome = await deleteStoredObjects(keys);
  return { failed: outcome.failed.map((entry) => entry.key) };
}

async function ensureMultipartAborted(jobId: string, job: GalleryDeletionJobDoc) {
  if (job.multipartAborted) return job;
  const plan = (await loadPlanSnapshot(jobId)) ?? (await buildEventDeletionPlan(job.eventId));
  const { abortOpenMultipartUploads } = await import("./event-deletion");
  await abortOpenMultipartUploads(plan.openUploads);
  return { ...job, multipartAborted: true, updatedAt: Date.now() };
}

async function advanceStoragePhase(jobId: string, job: GalleryDeletionJobDoc): Promise<GalleryDeletionJobDoc> {
  job = await ensureMultipartAborted(jobId, job);

  let keysTodo = [...job.failedKeys];
  let deletedFiles = job.deletedFiles;
  let nextStorageBatch = job.nextStorageBatch;

  while (keysTodo.length < GALLERY_DELETION_OBJECTS_PER_TICK && nextStorageBatch < job.storageBatchCount) {
    const batchSnap = await keyBatchRef(jobId, nextStorageBatch).get();
    nextStorageBatch += 1;
    const keys = Array.isArray(batchSnap.data()?.keys) ? (batchSnap.data()?.keys as string[]) : [];
    keysTodo.push(...keys);
  }

  if (!keysTodo.length && nextStorageBatch >= job.storageBatchCount) {
    return { ...job, phase: "firestore", failedKeys: [], nextStorageBatch, deletedFiles, updatedAt: Date.now() };
  }

  const chunk = keysTodo.slice(0, GALLERY_DELETION_OBJECTS_PER_TICK);
  const remainder = keysTodo.slice(GALLERY_DELETION_OBJECTS_PER_TICK);

  const { failed } = await deleteKeysChunk(chunk);
  const succeeded = chunk.length - failed.length;
  deletedFiles += succeeded;

  if (failed.length) {
    return {
      ...job,
      status: "failed",
      phase: "storage",
      deletedFiles,
      nextStorageBatch,
      failedKeys: [...failed, ...remainder],
      error: "Some media files could not be removed from storage. Retry to continue.",
      updatedAt: Date.now(),
    };
  }

  if (nextStorageBatch >= job.storageBatchCount && !remainder.length) {
    return {
      ...job,
      phase: "firestore",
      deletedFiles,
      nextStorageBatch,
      failedKeys: [],
      updatedAt: Date.now(),
    };
  }

  return {
    ...job,
    deletedFiles,
    nextStorageBatch,
    failedKeys: remainder,
    updatedAt: Date.now(),
  };
}

export async function advanceGalleryDeletionJob(jobId: string, uid: string): Promise<GalleryDeletionJobProgress> {
  if (!ID_PATTERN.test(jobId)) throw new EventCleanupError("Deletion job was not found.");

  const snap = await jobRef(jobId).get();
  if (!snap.exists) throw new EventCleanupError("Deletion job was not found.");
  let job = snap.data() as GalleryDeletionJobDoc;

  if (job.status === "completed") {
    return progressFromJob(jobId, job, buildResult(job));
  }

  if (job.status === "failed" && job.failedKeys.length) {
    job = { ...job, status: "running", error: null };
  }

  if (job.phase === "storage") {
    job = await advanceStoragePhase(jobId, job);
    await jobRef(jobId).set(job, { merge: true });
    if (job.status === "failed") return progressFromJob(jobId, job);
    if (job.phase !== "firestore") return progressFromJob(jobId, job);
  }

  if (job.phase === "firestore") {
    const plan = (await loadPlanSnapshot(jobId)) ?? (await buildEventDeletionPlan(job.eventId));
    try {
      await deleteOwnedEventFirestore(job.eventId, plan);
    } catch {
      job = {
        ...job,
        status: "failed",
        error: "Event cleanup did not finish. The gallery was kept so it can be deleted again.",
        updatedAt: Date.now(),
      };
      await jobRef(jobId).set(job, { merge: true });
      return progressFromJob(jobId, job);
    }
    job = { ...job, phase: job.sharedAccount ? "completed" : "client_login", updatedAt: Date.now() };
  }

  if (job.phase === "client_login") {
    try {
      await removeExclusiveClientLoginAfterLastGallery(job.clientId);
    } catch (error) {
      job = {
        ...job,
        status: "failed",
        phase: "client_login",
        error: error instanceof Error ? error.message : "The client login could not be removed.",
        updatedAt: Date.now(),
      };
      await jobRef(jobId).set(job, { merge: true });
      return progressFromJob(jobId, job);
    }
    job = { ...job, phase: "completed", status: "completed", updatedAt: Date.now() };
  }

  if (job.phase === "completed") {
    job = {
      ...job,
      status: "completed",
      resultMessage: job.sharedAccount
        ? "Gallery deleted. This client account is shared with other galleries, so the portal login was kept."
        : "Gallery deleted. The client's portal login was removed because no galleries remain.",
      updatedAt: Date.now(),
    };
    const result = buildResult(job);
    await jobRef(jobId).set(job, { merge: true });
    await cleanupJobArtifacts(jobId);
    return progressFromJob(jobId, job, result);
  }

  await jobRef(jobId).set(job, { merge: true });
  return progressFromJob(jobId, job);
}

function buildResult(job: GalleryDeletionJobDoc): GalleryPermanentDeletePayload {
  return {
    deleted: true,
    eventId: job.eventId,
    clientId: job.clientId,
    sharedAccount: job.sharedAccount,
    authDeleted: !job.sharedAccount,
    remainingGalleries: job.remainingGalleries,
    message: job.resultMessage ?? undefined,
  };
}

async function cleanupJobArtifacts(jobId: string) {
  const batchRefs = await jobRef(jobId).collection(KEY_BATCH_COLLECTION).listDocuments();
  await bulkDeleteDocumentRefs(batchRefs);
  const planRefs = await jobRef(jobId).collection("plan").listDocuments();
  await bulkDeleteDocumentRefs(planRefs);
}