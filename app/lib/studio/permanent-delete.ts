import "server-only";

import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { adminAuth, adminDb } from "../firebase-admin";
import { listEvents, PlatformError, requireStaff } from "../platform";
import { r2BucketName, r2Client } from "../r2";
import { deleteDocument, listClientDocuments } from "./documents";
import { CLIENT_RECORD_STATUSES, type ClientRecordStatus, saveClientRecordFromProfile } from "./client-records";
import { listSubGalleries } from "./sub-galleries";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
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

async function deleteR2Key(key: string, errors: string[]) {
  if (!key) return;
  try {
    await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: key }));
  } catch {
    errors.push(`r2:${key}`);
  }
}

async function purgeEventCompletely(eventId: string, errors: string[]) {
  const eventRef = adminDb.collection("events").doc(eventId);
  const assets = await eventRef.collection("assets").get();
  for (const doc of assets.docs) {
    const key = String(doc.data().key ?? "");
    await deleteR2Key(key, errors);
    await adminDb.collection("uploadAssets").doc(doc.id).delete().catch(() => errors.push(`firestore:uploadAssets/${doc.id}`));
  }
  const albums = await eventRef.collection("albums").get();
  for (const doc of albums.docs) {
    const designKey = String(doc.data().designKey ?? "");
    await deleteR2Key(designKey, errors);
  }
  const payments = await eventRef.collection("payments").get();
  for (const doc of payments.docs) {
    const receiptKey = String(doc.data().receiptKey ?? "");
    await deleteR2Key(receiptKey, errors);
  }
  for (const name of EVENT_SUBCOLLECTIONS) {
    const docs = await eventRef.collection(name).listDocuments();
    await Promise.all(docs.map((row) => row.delete().catch(() => errors.push(`firestore:events/${eventId}/${name}`))));
  }
  const jobs = await adminDb.collection("downloadJobs").where("eventId", "==", eventId).get();
  await Promise.all(jobs.docs.map((job) => job.ref.delete().catch(() => errors.push(`firestore:downloadJobs/${job.id}`))));
  await eventRef.delete().catch(() => errors.push(`firestore:events/${eventId}`));
}

async function deriveWeddingDate(clientId: string): Promise<string> {
  const events = (await listEvents()).filter((event) => event.clientId === clientId);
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
  await adminAuth.updateUser(clientId, { disabled: true }).catch(() => errors.push("auth:disable"));

  const weddingDate = await deriveWeddingDate(clientId);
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

  const events = (await listEvents()).filter((event) => event.clientId === clientId);
  for (const event of events) {
    await purgeEventCompletely(event.id, errors);
  }

  const profilePhotoKey = String(profile.profilePhotoKey ?? "");
  await deleteR2Key(profilePhotoKey, errors);

  const documents = await listClientDocuments(clientId, true).catch(() => []);
  for (const doc of documents) {
    await deleteDocument(clientId, doc.id).catch(() => errors.push(`document:${doc.id}`));
  }

  const comms = await adminDb.collection("clients").doc(clientId).collection("communications").listDocuments();
  await Promise.all(comms.map((row) => row.delete().catch(() => errors.push("communications"))));

  const activity = await adminDb.collection("activityLogs").where("clientId", "==", clientId).get();
  await Promise.all(activity.docs.map((row) => row.ref.delete().catch(() => errors.push(`activity:${row.id}`))));

  await adminDb.collection("clients").doc(clientId).delete().catch(() => errors.push("firestore:clients"));
  await adminDb.collection("users").doc(clientId).delete().catch(() => errors.push("firestore:users"));
  await adminAuth.deleteUser(clientId).catch(() => errors.push("auth:delete"));

  await adminDb.collection("deletionLogs").add({
    clientId,
    clientName,
    actorUid: staff.uid,
    recordId: saved.id,
    errors,
    createdAt: Date.now(),
  });

  const success = errors.length === 0;
  return {
    success,
    partial: errors.length > 0,
    recordId: saved.id,
    deletedEvents: events.length,
    errors,
    message: success
      ? "Client permanently deleted. Business record preserved."
      : "Client deletion completed with errors. Review the deletion log.",
  };
}