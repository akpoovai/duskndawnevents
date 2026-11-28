import "server-only";

import { adminDb } from "../firebase-admin";

export type PackageRecord = {
  id: string;
  name: string;
  description: string;
  price: number;
  services: string[];
  photographers: number;
  videographers: number;
  duration: string;
  deliverables: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
};

function packageFrom(id: string, data: FirebaseFirestore.DocumentData): PackageRecord {
  return {
    id,
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    price: Number(data.price ?? 0),
    services: Array.isArray(data.services) ? data.services.map(String) : [],
    photographers: Number(data.photographers ?? 1),
    videographers: Number(data.videographers ?? 0),
    duration: String(data.duration ?? ""),
    deliverables: String(data.deliverables ?? ""),
    archived: data.archived === true,
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

export async function listPackages(includeArchived = false) {
  const snapshot = await adminDb.collection("packages").orderBy("createdAt", "desc").get();
  return snapshot.docs.map((doc) => packageFrom(doc.id, doc.data())).filter((row) => includeArchived || !row.archived);
}

export async function savePackage(id: string | null, body: Partial<PackageRecord>) {
  const now = Date.now();
  const record = {
    name: String(body.name ?? "").trim().slice(0, 180),
    description: String(body.description ?? "").trim().slice(0, 4000),
    price: Number(body.price ?? 0),
    services: Array.isArray(body.services) ? body.services.map((s) => String(s).slice(0, 200)).slice(0, 40) : [],
    photographers: Number(body.photographers ?? 1),
    videographers: Number(body.videographers ?? 0),
    duration: String(body.duration ?? "").slice(0, 120),
    deliverables: String(body.deliverables ?? "").slice(0, 2000),
    archived: body.archived === true,
    updatedAt: now,
  };
  if (!record.name) throw new Error("Package name is required.");
  const docId = id ?? crypto.randomUUID();
  await adminDb.collection("packages").doc(docId).set({ ...record, createdAt: id ? undefined : now }, { merge: true });
  const snap = await adminDb.collection("packages").doc(docId).get();
  return packageFrom(docId, snap.data() ?? { ...record, createdAt: now });
}