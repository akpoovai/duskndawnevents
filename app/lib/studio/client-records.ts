import "server-only";

import { adminDb } from "../firebase-admin";
import { PlatformError, readJson, requireOwner, requireStaff } from "../platform";
import { ClientRecordClearError, clientRecordClearPhrase, commitDeletes } from "./client-record-clear";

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
  await requireOwner(request);
  const body = await readJson(request);
  const confirm = body && typeof body === "object" && typeof (body as { confirm?: unknown }).confirm === "string"
    ? (body as { confirm: string }).confirm.trim()
    : "";
  const snapshot = await adminDb.collection("clientRecords").get();
  if (confirm !== clientRecordClearPhrase(snapshot.size)) {
    throw new PlatformError(400, "Type CLEAR and the current record count to clear every client record.");
  }
  try {
    const cleared = await commitDeletes(snapshot.docs, async (chunk) => {
      const batch = adminDb.batch();
      for (const doc of chunk) batch.delete(doc.ref);
      await batch.commit();
    });
    return { cleared };
  } catch (error) {
    if (error instanceof ClientRecordClearError) throw new PlatformError(503, error.message);
    throw error;
  }
}

async function linkedClientSummary(formerClientId: string) {
  const trimmed = formerClientId.trim();
  if (!trimmed) return { linkedClientExists: false, linkedGalleryCount: 0 };
  const clientSnap = await adminDb.collection("clients").doc(trimmed).get();
  if (!clientSnap.exists) return { linkedClientExists: false, linkedGalleryCount: 0 };
  const events = await adminDb.collection("events").where("clientId", "==", trimmed).get();
  return { linkedClientExists: true, linkedGalleryCount: events.size };
}

export async function getClientRecord(request: Request, recordId: string) {
  await requireStaff(request);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(recordId)) throw new PlatformError(404, "Record was not found.");
  const snap = await adminDb.collection("clientRecords").doc(recordId).get();
  if (!snap.exists) throw new PlatformError(404, "Record was not found.");
  const record = recordFrom(recordId, snap.data() ?? {});
  const linked = await linkedClientSummary(record.formerClientId);
  return { ...record, ...linked };
}

export async function deleteClientRecord(request: Request, recordId: string) {
  await requireStaff(request);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(recordId)) throw new PlatformError(404, "Record was not found.");
  const ref = adminDb.collection("clientRecords").doc(recordId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Record was not found.");
  const record = recordFrom(recordId, snap.data() ?? {});
  const linked = await linkedClientSummary(record.formerClientId);
  await ref.delete();
  return { deleted: true, id: recordId, ...linked };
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