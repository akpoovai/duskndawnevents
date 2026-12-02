import "server-only";

import { adminDb } from "../firebase-admin";
import { PlatformError, requireStaff } from "../platform";

export const CLIENT_RECORD_STATUSES = ["completed", "album_issued"] as const;
export type ClientRecordStatus = (typeof CLIENT_RECORD_STATUSES)[number];

export type ClientRecord = {
  id: string;
  clientName: string;
  brideName: string;
  groomName: string;
  email: string;
  phone: string;
  weddingDate: string;
  status: ClientRecordStatus;
  formerClientId: string;
  createdAt: number;
  updatedAt: number;
};

function recordFrom(id: string, data: FirebaseFirestore.DocumentData): ClientRecord {
  const status = CLIENT_RECORD_STATUSES.includes(data.status) ? data.status : "completed";
  return {
    id,
    clientName: String(data.clientName ?? ""),
    brideName: String(data.brideName ?? ""),
    groomName: String(data.groomName ?? ""),
    email: String(data.email ?? ""),
    phone: String(data.phone ?? ""),
    weddingDate: String(data.weddingDate ?? ""),
    status,
    formerClientId: String(data.formerClientId ?? ""),
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

export async function listClientRecords(request: Request, search: string) {
  await requireStaff(request);
  const needle = search.trim().toLowerCase();
  const snapshot = await adminDb.collection("clientRecords").get();
  let rows = snapshot.docs.map((doc) => recordFrom(doc.id, doc.data())).sort((a, b) => b.createdAt - a.createdAt);
  if (needle) {
    rows = rows.filter((row) =>
      `${row.clientName} ${row.brideName} ${row.groomName} ${row.email} ${row.phone} ${row.weddingDate} ${row.status}`.toLowerCase().includes(needle),
    );
  }
  return rows;
}

export async function saveClientRecordFromProfile(input: {
  clientId: string;
  clientName: string;
  brideName: string;
  groomName: string;
  email: string;
  phone: string;
  weddingDate: string;
  status: ClientRecordStatus;
}) {
  const now = Date.now();
  const existing = await adminDb.collection("clientRecords").where("formerClientId", "==", input.clientId).limit(1).get();
  const payload = {
    clientName: input.clientName,
    brideName: input.brideName,
    groomName: input.groomName,
    email: input.email.toLowerCase(),
    phone: input.phone,
    weddingDate: input.weddingDate,
    status: input.status,
    formerClientId: input.clientId,
    updatedAt: now,
  };
  if (!existing.empty) {
    const ref = existing.docs[0].ref;
    await ref.set({ ...payload, createdAt: Number(existing.docs[0].data().createdAt ?? now) }, { merge: true });
    return recordFrom(ref.id, { ...existing.docs[0].data(), ...payload });
  }
  const id = crypto.randomUUID();
  await adminDb.collection("clientRecords").doc(id).set({ ...payload, createdAt: now });
  return recordFrom(id, { ...payload, createdAt: now });
}

export async function clearClientRecords(request: Request) {
  await requireStaff(request);
  const snapshot = await adminDb.collection("clientRecords").get();
  const docs = snapshot.docs;
  for (let index = 0; index < docs.length; index += 400) {
    const batch = adminDb.batch();
    for (const doc of docs.slice(index, index + 400)) batch.delete(doc.ref);
    await batch.commit();
  }
  return { cleared: docs.length };
}

export async function updateClientRecord(request: Request, recordId: string, body: unknown) {
  await requireStaff(request);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(recordId)) throw new PlatformError(404, "Record was not found.");
  const ref = adminDb.collection("clientRecords").doc(recordId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Record was not found.");
  if (!body || typeof body !== "object") throw new PlatformError(400, "Record details are required.");
  const record = body as Record<string, unknown>;
  const status = CLIENT_RECORD_STATUSES.includes(record.status as ClientRecordStatus)
    ? (record.status as ClientRecordStatus)
    : (snap.data()?.status as ClientRecordStatus);
  const patch = {
    ...(typeof record.clientName === "string" ? { clientName: record.clientName.trim().slice(0, 120) } : {}),
    ...(typeof record.brideName === "string" ? { brideName: record.brideName.trim().slice(0, 120) } : {}),
    ...(typeof record.groomName === "string" ? { groomName: record.groomName.trim().slice(0, 120) } : {}),
    ...(typeof record.email === "string" ? { email: record.email.trim().toLowerCase().slice(0, 180) } : {}),
    ...(typeof record.phone === "string" ? { phone: record.phone.trim().slice(0, 40) } : {}),
    ...(typeof record.weddingDate === "string" ? { weddingDate: record.weddingDate.trim().slice(0, 16) } : {}),
    status,
    updatedAt: Date.now(),
  };
  await ref.update(patch);
  const updated = await ref.get();
  return recordFrom(recordId, updated.data() ?? {});
}