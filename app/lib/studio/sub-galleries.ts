import "server-only";

import { adminDb } from "../firebase-admin";

export type SubGallery = {
  id: string;
  name: string;
  date: string;
  sortOrder: number;
  allowSelection: boolean;
  allowDownload: boolean;
  createdAt: number;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function folderDate(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const trimmed = value.trim();
  if (!DATE_PATTERN.test(trimmed)) throw new Error("Folder date must be YYYY-MM-DD.");
  return trimmed;
}

export async function ensureDefaultSubGallery(eventId: string) {
  const ref = adminDb.collection("events").doc(eventId).collection("subGalleries");
  const existing = await ref.limit(1).get();
  if (!existing.empty) return subGalleryFrom(existing.docs[0].id, existing.docs[0].data());
  const id = "main";
  const now = Date.now();
  const record = { name: "Main", sortOrder: 0, allowSelection: true, allowDownload: true, createdAt: now };
  await ref.doc(id).set(record);
  return subGalleryFrom(id, record);
}

export async function listSubGalleries(eventId: string, options?: { ensureDefault?: boolean }) {
  const ensureDefault = options?.ensureDefault !== false;
  const snapshot = await adminDb.collection("events").doc(eventId).collection("subGalleries").orderBy("sortOrder").get();
  if (snapshot.empty) {
    if (ensureDefault) return [await ensureDefaultSubGallery(eventId)];
    return [];
  }
  return snapshot.docs.map((doc) => subGalleryFrom(doc.id, doc.data()));
}

function subGalleryFrom(id: string, data: FirebaseFirestore.DocumentData): SubGallery {
  return {
    id,
    name: String(data.name ?? "Gallery"),
    date: typeof data.date === "string" ? data.date : "",
    sortOrder: Number(data.sortOrder ?? 0),
    allowSelection: data.allowSelection !== false,
    allowDownload: data.allowDownload !== false,
    createdAt: Number(data.createdAt ?? 0),
  };
}

export async function createSubGallery(eventId: string, name: string, date?: string) {
  const trimmed = name.trim().slice(0, 120);
  if (!trimmed) throw new Error("Sub-gallery name is required.");
  const folderDateValue = date ? folderDate(date) : "";
  const snapshot = await adminDb.collection("events").doc(eventId).collection("subGalleries").get();
  const sortOrder = snapshot.size;
  const id = crypto.randomUUID();
  const now = Date.now();
  const record = { name: trimmed, date: folderDateValue, sortOrder, allowSelection: true, allowDownload: true, createdAt: now };
  await adminDb.collection("events").doc(eventId).collection("subGalleries").doc(id).set(record);
  return subGalleryFrom(id, record);
}

export async function updateSubGallery(eventId: string, subGalleryId: string, patch: Partial<SubGallery> & { date?: string }) {
  const ref = adminDb.collection("events").doc(eventId).collection("subGalleries").doc(subGalleryId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Sub-gallery not found.");
  await ref.update({
    ...(patch.name ? { name: patch.name.trim().slice(0, 120) } : {}),
    ...(patch.date !== undefined ? { date: folderDate(patch.date) } : {}),
    ...(typeof patch.sortOrder === "number" ? { sortOrder: patch.sortOrder } : {}),
    ...(typeof patch.allowSelection === "boolean" ? { allowSelection: patch.allowSelection } : {}),
    ...(typeof patch.allowDownload === "boolean" ? { allowDownload: patch.allowDownload } : {}),
    updatedAt: Date.now(),
  });
  const updated = await ref.get();
  return subGalleryFrom(subGalleryId, updated.data() ?? {});
}

export function foldersForClientPortal(folders: SubGallery[]) {
  const custom = folders.filter((folder) => folder.id !== "main" || folder.name !== "Main");
  return custom.length > 0 ? custom : folders;
}

export async function deleteSubGallery(eventId: string, subGalleryId: string) {
  if (subGalleryId === "main") throw new Error("The main gallery cannot be deleted.");
  const ref = adminDb.collection("events").doc(eventId).collection("subGalleries").doc(subGalleryId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Folder not found.");
  const assets = await adminDb.collection("events").doc(eventId).collection("assets").where("subGalleryId", "==", subGalleryId).limit(1).get();
  if (!assets.empty) throw new Error("Move or delete files in this folder first.");
  await ref.delete();
  return { deleted: true };
}