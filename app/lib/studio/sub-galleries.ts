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

async function assertUniqueFolderName(eventId: string, name: string, exceptId?: string) {
  const normalized = name.trim().toLowerCase();
  const snapshot = await adminDb.collection("events").doc(eventId).collection("subGalleries").get();
  for (const doc of snapshot.docs) {
    if (exceptId && doc.id === exceptId) continue;
    if (String(doc.data().name ?? "").trim().toLowerCase() === normalized) {
      throw new Error("A folder with this name already exists.");
    }
  }
}

export async function countFolderAssets(eventId: string, subGalleryId: string) {
  const snapshot = await adminDb
    .collection("events")
    .doc(eventId)
    .collection("assets")
    .where("subGalleryId", "==", subGalleryId)
    .get();
  return snapshot.docs.filter((doc) => {
    const status = String(doc.data().status ?? "");
    return status === "completed" || status === "uploading" || status === "pending";
  }).length;
}

export async function createSubGallery(eventId: string, name: string, date?: string) {
  const trimmed = name.trim().slice(0, 120);
  if (!trimmed) throw new Error("Folder name is required.");
  await assertUniqueFolderName(eventId, trimmed);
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
  if (!snap.exists) throw new Error("Folder not found.");
  const nextName = patch.name ? patch.name.trim().slice(0, 120) : "";
  if (patch.name !== undefined) {
    if (!nextName) throw new Error("Folder name is required.");
    await assertUniqueFolderName(eventId, nextName, subGalleryId);
  }
  await ref.update({
    ...(patch.name ? { name: nextName } : {}),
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
  if (subGalleryId === "main") throw new Error("The main folder cannot be deleted.");
  const ref = adminDb.collection("events").doc(eventId).collection("subGalleries").doc(subGalleryId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Folder not found.");
  const photoCount = await countFolderAssets(eventId, subGalleryId);
  if (photoCount > 0) {
    throw new Error(
      `This folder contains ${photoCount} photo${photoCount === 1 ? "" : "s"}. Move or delete them before deleting the folder.`,
    );
  }
  await ref.delete();
  return { deleted: true };
}