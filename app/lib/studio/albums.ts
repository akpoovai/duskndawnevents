import "server-only";

import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { adminDb } from "../firebase-admin";
import { getR2BucketName, r2Client } from "../r2";
import { ALBUM_STATUSES } from "./constants";
import { logActivity } from "./activity";

export type AlbumRecord = {
  id: string;
  eventId: string;
  status: (typeof ALBUM_STATUSES)[number];
  revision: number;
  designKey: string | null;
  designFilename: string | null;
  clientNotes: string;
  approvedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

function albumFrom(id: string, data: FirebaseFirestore.DocumentData): AlbumRecord {
  return {
    id,
    eventId: String(data.eventId ?? ""),
    status: ALBUM_STATUSES.includes(data.status) ? data.status : "selection_pending",
    revision: Number(data.revision ?? 1),
    designKey: data.designKey ? String(data.designKey) : null,
    designFilename: data.designFilename ? String(data.designFilename) : null,
    clientNotes: String(data.clientNotes ?? ""),
    approvedAt: typeof data.approvedAt === "number" ? data.approvedAt : null,
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

export async function getOrCreateAlbum(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("albums").limit(1).get();
  if (!snapshot.empty) return albumFrom(snapshot.docs[0].id, snapshot.docs[0].data());
  const id = "primary";
  const now = Date.now();
  const record = { eventId, status: "selection_pending", revision: 1, designKey: null, designFilename: null, clientNotes: "", approvedAt: null, createdAt: now, updatedAt: now };
  await adminDb.collection("events").doc(eventId).collection("albums").doc(id).set(record);
  return albumFrom(id, record);
}

export async function presignAlbumDesignUpload(eventId: string, filename: string, contentType: string, size: number) {
  if (!contentType.startsWith("image/") && contentType !== "application/pdf") throw new Error("Album design must be an image or PDF.");
  if (size < 1 || size > 80 * 1024 * 1024) throw new Error("File too large.");
  const album = await getOrCreateAlbum(eventId);
  const ext = filename.split(".").pop()?.toLowerCase() || "pdf";
  const key = `events/${eventId}/albums/${album.id}-rev${album.revision + 1}.${ext}`;
  const url = await getSignedUrl(r2Client, new PutObjectCommand({ Bucket: getR2BucketName(), Key: key, ContentType: contentType, ContentLength: size }), { expiresIn: 600 });
  return { uploadUrl: url, key, albumId: album.id, revision: album.revision + 1 };
}

export async function completeAlbumDesign(eventId: string, key: string, filename: string) {
  const album = await getOrCreateAlbum(eventId);
  const now = Date.now();
  await adminDb.collection("events").doc(eventId).collection("albums").doc(album.id).update({
    designKey: key,
    designFilename: filename,
    status: "design_uploaded",
    revision: album.revision + 1,
    approvedAt: null,
    updatedAt: now,
  });
  await adminDb.collection("events").doc(eventId).collection("albumRevisions").add({
    eventId,
    albumId: album.id,
    key,
    filename,
    revision: album.revision + 1,
    createdAt: now,
  });
  return getOrCreateAlbum(eventId);
}

export async function clientAlbumAction(eventId: string, clientId: string, action: "approve" | "revision", notes: string) {
  const album = await getOrCreateAlbum(eventId);
  const now = Date.now();
  if (action === "approve") {
    await adminDb.collection("events").doc(eventId).collection("albums").doc(album.id).update({ status: "approved", approvedAt: now, clientNotes: notes.slice(0, 2000), updatedAt: now });
    await logActivity({ type: "album_approved", clientId, eventId, actorUid: clientId, actorRole: "client" });
  } else {
    await adminDb.collection("events").doc(eventId).collection("albums").doc(album.id).update({ status: "revision_requested", clientNotes: notes.slice(0, 2000), approvedAt: null, updatedAt: now });
    await logActivity({ type: "album_revision_requested", clientId, eventId, actorUid: clientId, actorRole: "client", metadata: { notes } });
  }
  const updated = await adminDb.collection("events").doc(eventId).collection("albums").doc(album.id).get();
  return albumFrom(album.id, updated.data() ?? {});
}

export async function albumDesignUrl(key: string) {
  return getSignedUrl(r2Client, new GetObjectCommand({ Bucket: getR2BucketName(), Key: key, ResponseContentDisposition: "inline" }), { expiresIn: 600 });
}