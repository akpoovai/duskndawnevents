import "server-only";

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { adminDb } from "../firebase-admin";
import { r2BucketName, r2Client } from "../r2";
import { DOCUMENT_TYPES } from "./constants";

export type DocumentRecord = {
  id: string;
  clientId: string;
  eventId: string | null;
  name: string;
  type: (typeof DOCUMENT_TYPES)[number];
  key: string;
  visibleToClient: boolean;
  notes: string;
  createdAt: number;
};

function documentFrom(id: string, data: FirebaseFirestore.DocumentData): DocumentRecord {
  return {
    id,
    clientId: String(data.clientId ?? ""),
    eventId: data.eventId ? String(data.eventId) : null,
    name: String(data.name ?? "Document"),
    type: DOCUMENT_TYPES.includes(data.type) ? data.type : "other",
    key: String(data.key ?? ""),
    visibleToClient: data.visibleToClient === true,
    notes: String(data.notes ?? ""),
    createdAt: Number(data.createdAt ?? 0),
  };
}

export async function listClientDocuments(clientId: string, staffView: boolean) {
  const snapshot = await adminDb.collection("clients").doc(clientId).collection("documents").orderBy("createdAt", "desc").get();
  return snapshot.docs
    .map((doc) => documentFrom(doc.id, doc.data()))
    .filter((row) => staffView || row.visibleToClient);
}

export async function presignDocumentUpload(clientId: string, input: { name: string; type: string; eventId?: string; contentType: string; size: number }) {
  if (!DOCUMENT_TYPES.includes(input.type as (typeof DOCUMENT_TYPES)[number])) throw new Error("Invalid document type.");
  if (input.size < 1 || input.size > 40 * 1024 * 1024) throw new Error("Document too large.");
  const id = crypto.randomUUID();
  const ext = input.contentType.includes("pdf") ? "pdf" : "bin";
  const key = `clients/${clientId}/documents/${id}.${ext}`;
  const url = await getSignedUrl(
    r2Client,
    new PutObjectCommand({ Bucket: r2BucketName, Key: key, ContentType: input.contentType, ContentLength: input.size }),
    { expiresIn: 600 },
  );
  return { documentId: id, uploadUrl: url, key };
}

export async function completeDocument(clientId: string, data: { documentId: string; key: string; name: string; type: string; eventId?: string; visibleToClient: boolean; notes: string }) {
  const now = Date.now();
  const record = {
    clientId,
    eventId: data.eventId ?? null,
    name: data.name.trim().slice(0, 180),
    type: data.type,
    key: data.key,
    visibleToClient: data.visibleToClient,
    notes: data.notes.trim().slice(0, 2000),
    createdAt: now,
  };
  await adminDb.collection("clients").doc(clientId).collection("documents").doc(data.documentId).set(record);
  return documentFrom(data.documentId, record);
}

export async function documentDownloadUrl(key: string, filename: string) {
  return getSignedUrl(
    r2Client,
    new GetObjectCommand({ Bucket: r2BucketName, Key: key, ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.\- ()]/g, "")}"` }),
    { expiresIn: 600 },
  );
}

export async function deleteDocument(clientId: string, documentId: string) {
  const ref = adminDb.collection("clients").doc(clientId).collection("documents").doc(documentId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Document not found.");
  const key = snap.data()?.key;
  if (typeof key === "string") {
    await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: key })).catch(() => undefined);
  }
  await ref.delete();
}