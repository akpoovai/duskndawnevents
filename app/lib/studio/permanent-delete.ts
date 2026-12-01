import "server-only";

import { DeleteObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { adminAuth, adminDb } from "../firebase-admin";
import { PlatformError, requireStaff } from "../platform";
import { r2BucketName, r2Client } from "../r2";
import { deleteDocument, listClientDocuments } from "./documents";
import { CLIENT_RECORD_STATUSES, type ClientRecordStatus, saveClientRecordFromProfile } from "./client-records";
import { purgeAlbumProjectsForClient } from "./album-projects";
import { purgeStaffNotes } from "./client-staff-notes";
import { listSubGalleries } from "./sub-galleries";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const R2_DELETE_BATCH = 25;

const EVENT_SUBCOLLECTIONS = [
  "assets",
  "selections",
  "favourites",
  "subGalleries",
  "members",
  "downloadHistory",
  "payments",
  "albums",
  "uploadIdempotency",
] as const;

type EventRow = { id: string; clientId: string; date?: string };

async function listClientEvents(clientId: string): Promise<EventRow[]> {
  const snapshot = await adminDb.collection("events").where("clientId", "==", clientId).get();
  return snapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      clientId: String(data.clientId ?? ""),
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

async function collectR2KeysForClient(clientId: string, events: EventRow[], profilePhotoKey: string): Promise<Set<string>> {
  const keys = new Set<string>();
  if (profilePhotoKey.trim()) keys.add(profilePhotoKey.trim());

  for (const event of events) {
    await assertEventOwnedByClient(event.id, clientId);
    const eventRef = adminDb.collection("events").doc(event.id);

    const assets = await eventRef.collection("assets").get();
    for (const doc of assets.docs) {
      const key = String(doc.data().key ?? "").trim();
      if (key) keys.add(key);
    }

    const albums = await eventRef.collection("albums").get();
    for (const doc of albums.docs) {
      const designKey = String(doc.data().designKey ?? "").trim();
      if (designKey) keys.add(designKey);
    }

    const payments = await eventRef.collection("payments").get();
    for (const doc of payments.docs) {
      const receiptKey = String(doc.data().receiptKey ?? "").trim();
      if (receiptKey) keys.add(receiptKey);
    }

    const uploads = await adminDb.collection("uploadAssets").where("eventId", "==", event.id).get();
    for (const doc of uploads.docs) {
      const key = String(doc.data().key ?? "").trim();
      if (key) keys.add(key);
    }
  }

  const documents = await listClientDocuments(clientId, true).catch(() => []);
  for (const doc of documents) {
    if (doc.key.trim()) keys.add(doc.key.trim());
  }

  const albumSnapshot = await adminDb.collection("albumProjects").where("clientId", "==", clientId).get();
  for (const project of albumSnapshot.docs) {
    const pages = await project.ref.collection("pages").get();
    for (const page of pages.docs) {
      const key = String(page.data().imageKey ?? "").trim();
      if (key) keys.add(key);
    }
  }

  return keys;
}

async function deleteR2Keys(keys: Set<string>, errors: string[]) {
  const list = [...keys];
  for (let offset = 0; offset < list.length; offset += R2_DELETE_BATCH) {
    const batch = list.slice(offset, offset + R2_DELETE_BATCH);
    if (!batch.length) continue;

    if (batch.length === 1) {
      try {
        await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: batch[0] }));
      } catch {
        errors.push(`r2:${batch[0]}`);
      }
      continue;
    }

    try {
      const response = await r2Client.send(
        new DeleteObjectsCommand({
          Bucket: r2BucketName,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      for (const entry of response.Errors ?? []) {
        if (entry.Key) errors.push(`r2:${entry.Key}`);
      }
    } catch {
      for (const key of batch) errors.push(`r2:${key}`);
    }
  }
}

async function purgeEventFirestore(eventId: string, clientId: string, errors: string[]) {
  await assertEventOwnedByClient(eventId, clientId);
  const eventRef = adminDb.collection("events").doc(eventId);

  const uploads = await adminDb.collection("uploadAssets").where("eventId", "==", eventId).get();
  await Promise.all(uploads.docs.map((job) => job.ref.delete().catch(() => errors.push(`firestore:uploadAssets/${job.id}`))));

  for (const name of EVENT_SUBCOLLECTIONS) {
    const docs = await eventRef.collection(name).listDocuments();
    await Promise.all(docs.map((row) => row.delete().catch(() => errors.push(`firestore:events/${eventId}/${name}`))));
  }

  const jobs = await adminDb.collection("downloadJobs").where("eventId", "==", eventId).get();
  await Promise.all(jobs.docs.map((job) => job.ref.delete().catch(() => errors.push(`firestore:downloadJobs/${job.id}`))));

  await eventRef.delete().catch(() => errors.push(`firestore:events/${eventId}`));
}

async function purgeAdminNotificationsForEvents(eventIds: string[], errors: string[]) {
  for (const eventId of eventIds) {
    const snapshot = await adminDb.collection("adminNotifications").where("reminderId", "==", eventId).get();
    await Promise.all(snapshot.docs.map((row) => row.ref.delete().catch(() => errors.push(`firestore:adminNotifications/${row.id}`))));
  }
}

async function deriveWeddingDate(clientId: string, events: EventRow[]): Promise<string> {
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

export async function permanentlyDeleteClient(request: Request, clientId: string, body: unknown) {
  const staff = await requireStaff(request);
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

  const errors: string[] = [];
  const events = await listClientEvents(clientId);
  const eventIds = events.map((row) => row.id);
  const profilePhotoKey = String(profile.profilePhotoKey ?? "");

  await adminAuth.updateUser(clientId, { disabled: true }).catch(() => errors.push("auth:disable"));
  if (errors.includes("auth:disable")) {
    throw new PlatformError(500, "Could not disable the client account. Deletion was not started.");
  }

  const r2Keys = await collectR2KeysForClient(clientId, events, profilePhotoKey);
  const r2Errors: string[] = [];
  await deleteR2Keys(r2Keys, r2Errors);

  if (r2Errors.length > 0) {
    await adminDb.collection("deletionLogs").add({
      clientId,
      clientName,
      actorUid: staff.uid,
      phase: "r2_failed",
      errors: r2Errors,
      r2KeyCount: r2Keys.size,
      createdAt: Date.now(),
    });
    return {
      success: false,
      partial: true,
      recordId: null as string | null,
      deletedEvents: 0,
      errors: r2Errors,
      message:
        "Cloudflare R2 cleanup did not complete. The client account is disabled but profile and galleries were not removed. You can retry deletion after fixing storage access.",
    };
  }

  await purgeAlbumProjectsForClient(clientId, errors);
  await purgeStaffNotes(clientId).catch(() => errors.push("staffNotes"));
  await purgeAdminNotificationsForEvents(eventIds, errors);

  for (const event of events) {
    await purgeEventFirestore(event.id, clientId, errors);
  }

  const documents = await listClientDocuments(clientId, true).catch(() => []);
  for (const doc of documents) {
    await deleteDocument(clientId, doc.id).catch(() => errors.push(`document:${doc.id}`));
  }

  const comms = await adminDb.collection("clients").doc(clientId).collection("communications").listDocuments();
  await Promise.all(comms.map((row) => row.delete().catch(() => errors.push("communications"))));

  const activity = await adminDb.collection("activityLogs").where("clientId", "==", clientId).get();
  await Promise.all(activity.docs.map((row) => row.ref.delete().catch(() => errors.push(`activity:${row.id}`))));

  const weddingDate = await deriveWeddingDate(clientId, events);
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

  await adminDb.collection("clients").doc(clientId).delete().catch(() => errors.push("firestore:clients"));
  await adminDb.collection("users").doc(clientId).delete().catch(() => errors.push("firestore:users"));
  await adminAuth.deleteUser(clientId).catch(() => errors.push("auth:delete"));

  await adminDb.collection("deletionLogs").add({
    clientId,
    clientName,
    actorUid: staff.uid,
    recordId: saved.id,
    errors,
    r2KeysDeleted: r2Keys.size,
    createdAt: Date.now(),
  });

  const r2Success = r2Errors.length === 0;
  const success = r2Success && errors.length === 0;
  return {
    success,
    partial: !success,
    recordId: saved.id,
    deletedEvents: events.length,
    errors: [...r2Errors, ...errors],
    message: success
      ? "Client permanently deleted. Business record preserved."
      : "Client data was removed but some cleanup steps failed. Review the deletion log and retry if needed.",
  };
}