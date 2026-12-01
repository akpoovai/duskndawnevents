import "server-only";

import { adminDb } from "../firebase-admin";
import { PlatformError, requireStaff } from "../platform";
import { logActivity } from "./activity";

export type StaffNote = {
  id: string;
  text: string;
  authorUid: string;
  authorName: string;
  createdAt: number;
  updatedAt: number;
};

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function noteFrom(id: string, data: FirebaseFirestore.DocumentData): StaffNote {
  return {
    id,
    text: String(data.text ?? ""),
    authorUid: String(data.authorUid ?? ""),
    authorName: String(data.authorName ?? "Studio"),
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

function notesRef(clientId: string) {
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  return adminDb.collection("clients").doc(clientId).collection("staffNotes");
}

export async function listStaffNotes(request: Request, clientId: string) {
  await requireStaff(request);
  const client = await adminDb.collection("clients").doc(clientId).get();
  if (!client.exists) throw new PlatformError(404, "Client was not found.");
  const snapshot = await notesRef(clientId).orderBy("createdAt", "desc").get();
  return snapshot.docs.map((doc) => noteFrom(doc.id, doc.data()));
}

export async function createStaffNote(request: Request, clientId: string, body: unknown) {
  const staff = await requireStaff(request);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Note text is required.");
  const text = String((body as { text?: unknown }).text ?? "").trim();
  if (!text) throw new PlatformError(400, "Note text is required.");
  const client = await adminDb.collection("clients").doc(clientId).get();
  if (!client.exists) throw new PlatformError(404, "Client was not found.");
  const now = Date.now();
  const id = crypto.randomUUID();
  const record = {
    text: text.slice(0, 8000),
    authorUid: staff.uid,
    authorName: staff.name || "Studio",
    createdAt: now,
    updatedAt: now,
  };
  await notesRef(clientId).doc(id).set(record);
  await logActivity({
    type: "internal_note_added",
    clientId,
    actorUid: staff.uid,
    actorRole: "staff",
    metadata: { noteId: id },
  });
  return noteFrom(id, record);
}

export async function updateStaffNote(request: Request, clientId: string, noteId: string, body: unknown) {
  const staff = await requireStaff(request);
  const ref = notesRef(clientId).doc(noteId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Note was not found.");
  if (!body || typeof body !== "object") throw new PlatformError(400, "Note text is required.");
  const text = String((body as { text?: unknown }).text ?? "").trim();
  if (!text) throw new PlatformError(400, "Note text is required.");
  const now = Date.now();
  await ref.update({ text: text.slice(0, 8000), updatedAt: now, authorUid: staff.uid, authorName: staff.name || "Studio" });
  const updated = await ref.get();
  return noteFrom(noteId, updated.data() ?? {});
}

export async function deleteStaffNote(request: Request, clientId: string, noteId: string) {
  await requireStaff(request);
  const ref = notesRef(clientId).doc(noteId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Note was not found.");
  await ref.delete();
  return { deleted: true };
}

export async function purgeStaffNotes(clientId: string) {
  const docs = await notesRef(clientId).listDocuments();
  await Promise.all(docs.map((doc) => doc.delete()));
}