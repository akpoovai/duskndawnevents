import "server-only";

import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "../firebase-admin";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function storedKey(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export type OpenMultipartUpload = { key: string; uploadId: string };

export type AlbumProjectCleanup = {
  projectRef: DocumentReference;
  pageRefs: DocumentReference[];
};

export type EventDeletionPlan = {
  eventId: string;
  storageKeys: string[];
  openUploads: OpenMultipartUpload[];
  albumProjects: AlbumProjectCleanup[];
  eventExists: boolean;
};

function rememberOpenUpload(target: Map<string, OpenMultipartUpload>, data: FirebaseFirestore.DocumentData) {
  const key = storedKey(data.key);
  const uploadId = data.uploadId;
  if (!key || data.status === "completed" || typeof uploadId !== "string" || !uploadId) return;
  target.set(`${key}\n${uploadId}`, { key, uploadId });
}

/**
 * Single pass over Firestore to list storage keys and child records to remove later.
 * Does not delete anything.
 */
export async function buildEventDeletionPlan(eventId: string): Promise<EventDeletionPlan> {
  if (!ID_PATTERN.test(eventId)) {
    return { eventId, storageKeys: [], openUploads: [], albumProjects: [], eventExists: false };
  }

  const eventRef = adminDb.collection("events").doc(eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) {
    return { eventId, storageKeys: [], openUploads: [], albumProjects: [], eventExists: false };
  }

  const keys = new Set<string>();
  const openUploads = new Map<string, OpenMultipartUpload>();
  const albumProjects: AlbumProjectCleanup[] = [];

  const assets = await eventRef.collection("assets").get();
  for (const doc of assets.docs) {
    const data = doc.data();
    const key = storedKey(data.key);
    if (key) keys.add(key);
    const previous = storedKey(data.previousStorageKey);
    if (previous) keys.add(previous);
    rememberOpenUpload(openUploads, data);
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
    albumProjects.push({
      projectRef: project.ref,
      pageRefs: pages.docs.map((doc) => doc.ref),
    });
  }

  return {
    eventId,
    storageKeys: [...keys],
    openUploads: [...openUploads.values()],
    albumProjects,
    eventExists: true,
  };
}