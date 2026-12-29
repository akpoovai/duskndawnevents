import "server-only";

import type { DocumentReference } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../firebase-admin";
import { deleteStoredObject } from "../r2-delete";
import { EventCleanupError } from "./event-deletion";
import { purgeStaffNotes } from "./client-staff-notes";
import { startGalleryDeletionJob, type GalleryDeletionStartResult } from "./gallery-deletion-job";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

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

export async function remainingClientGalleries(clientId: string, excludingEventId: string) {
  const snapshot = await adminDb.collection("events").where("clientId", "==", clientId).get();
  return snapshot.docs.filter((doc) => doc.id !== excludingEventId && String(doc.data().status ?? "") !== "cancelled");
}

export async function removeExclusiveClientLoginAfterLastGallery(clientId: string) {
  if (!ID_PATTERN.test(clientId)) return;

  const clientSnap = await adminDb.collection("clients").doc(clientId).get();
  const profilePhotoKey = clientSnap.exists ? storedKey(clientSnap.data()?.profilePhotoKey) : "";
  if (profilePhotoKey) {
    try {
      await deleteStoredObject(profilePhotoKey);
    } catch {
      throw new EventCleanupError("The client profile photo could not be removed. The login was kept.");
    }
  }

  const projects = await adminDb.collection("albumProjects").where("clientId", "==", clientId).get();
  for (const project of projects.docs) {
    if (String(project.data().clientId ?? "") !== clientId) continue;
    const pages = await project.ref.collection("pages").get();
    for (const page of pages.docs) {
      const key = storedKey(page.data().imageKey);
      if (key) await deleteStoredObject(key);
    }
    await deleteRefs(pages.docs.map((doc) => doc.ref));
    await project.ref.delete();
  }

  await purgeStaffNotes(clientId);
  const communications = await adminDb.collection("clients").doc(clientId).collection("communications").listDocuments();
  await deleteRefs(communications);

  const portalForClient = await adminDb.collection("clientPortalNotifications").where("clientId", "==", clientId).get();
  await deleteRefs(portalForClient.docs.filter((doc) => String(doc.data().clientId ?? "") === clientId).map((doc) => doc.ref));

  await adminDb.collection("users").doc(clientId).delete();
  try {
    await adminAuth.deleteUser(clientId);
  } catch (error) {
    if (!isMissingAuthUser(error)) throw error;
  }
  if (clientSnap.exists) await adminDb.collection("clients").doc(clientId).delete();
}

export type GalleryPermanentDeleteResult =
  | ({ deleted: true; async: false } & import("./gallery-deletion-job").GalleryPermanentDeletePayload)
  | ({ deleted: true } & import("./gallery-deletion-job").GalleryDeletionJobProgress);

/**
 * Permanently deletes one gallery (event) and its owned data.
 * Large galleries return a job handle; call advanceGalleryDeletionJob until done.
 */
export async function permanentlyDeleteGallery(eventId: string, actorUid: string): Promise<GalleryPermanentDeleteResult> {
  const outcome = await startGalleryDeletionJob(eventId, actorUid);
  if (!outcome.async) {
    return outcome;
  }
  return { deleted: true, ...outcome };
}