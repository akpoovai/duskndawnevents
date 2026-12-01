import "server-only";

import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { adminDb } from "../firebase-admin";
import { r2BucketName, r2Client } from "../r2";
import { ForbiddenError } from "../auth-server";
import { assertClientGalleryUnlocked, clientDownloadPermitted, eventFrom } from "../platform";
import { logActivity } from "./activity";

export type DownloadJob = {
  id: string;
  eventId: string;
  clientId: string;
  type: "selected" | "gallery" | "sub_gallery";
  subGalleryId: string | null;
  status: "ready" | "failed";
  manifest: { assetId: string; url: string; filename: string }[];
  createdAt: number;
  expiresAt: number;
  error: string | null;
};

async function signedManifest(eventId: string, assetDocs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  return Promise.all(
    assetDocs.map(async (doc) => {
      const key = String(doc.data().key ?? "");
      const filename = String(doc.data().originalFilename ?? "download");
      const url = await getSignedUrl(
        r2Client,
        new GetObjectCommand({ Bucket: r2BucketName, Key: key, ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.\- ()]/g, "")}"` }),
        { expiresIn: 3600 },
      );
      return { assetId: doc.id, url, filename };
    }),
  );
}

export async function createDownloadJob(input: {
  eventId: string;
  clientId: string;
  type: DownloadJob["type"];
  subGalleryId?: string | null;
  selectedOnly?: boolean;
}) {
  const eventRef = adminDb.collection("events").doc(input.eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) throw new ForbiddenError("Event was not found.");
  const event = eventFrom(input.eventId, eventSnap.data() ?? {});
  if (event.clientId !== input.clientId) throw new ForbiddenError("Event was not found.");
  assertClientGalleryUnlocked(event);
  if (!clientDownloadPermitted(event)) {
    throw new ForbiddenError("Download permission has not been approved for this gallery.");
  }
  const snapshot = await eventRef.collection("assets").where("status", "==", "completed").get();
  let docs = snapshot.docs;
  if (input.selectedOnly || input.type === "selected") {
    const selections = await adminDb.collection("events").doc(input.eventId).collection("selections").get();
    const selectedIds = new Set(selections.docs.map((doc) => doc.id));
    docs = docs.filter((doc) => selectedIds.has(doc.id));
  } else if (input.type === "sub_gallery" && input.subGalleryId) {
    docs = docs.filter((doc) => String(doc.data().subGalleryId ?? "main") === input.subGalleryId);
  }
  const manifest = await signedManifest(input.eventId, docs);
  const downloadLimit = event.downloadLimit;
  const fileCount = manifest.length;
  if (downloadLimit > 0 && fileCount > 0) {
    await adminDb.runTransaction(async (transaction) => {
      const fresh = await transaction.get(eventRef);
      const nextCount = Number(fresh.data()?.downloadCount ?? 0);
      const max = Number(fresh.data()?.downloadLimit ?? 0);
      if (max > 0 && nextCount + fileCount > max) {
        throw new ForbiddenError(`This download would exceed your limit (${max} files). ${Math.max(0, max - nextCount)} remaining.`);
      }
      transaction.update(eventRef, { downloadCount: nextCount + fileCount, updatedAt: Date.now() });
    });
    const batch = manifest.map((entry) =>
      adminDb.collection("events").doc(input.eventId).collection("downloadHistory").add({
        assetId: entry.assetId,
        clientId: input.clientId,
        type: "bulk",
        createdAt: Date.now(),
      }),
    );
    await Promise.all(batch);
  }
  const now = Date.now();
  const id = crypto.randomUUID();
  const job = {
    eventId: input.eventId,
    clientId: input.clientId,
    type: input.type,
    subGalleryId: input.subGalleryId ?? null,
    status: "ready" as const,
    manifest,
    createdAt: now,
    expiresAt: now + 24 * 60 * 60 * 1000,
    error: manifest.length > 500 ? "Large gallery: download in batches from the manifest. Server-side ZIP is not used above 500 files." : null,
  };
  await adminDb.collection("downloadJobs").doc(id).set(job);
  await logActivity({
    type: input.selectedOnly ? "download_selected" : "download_gallery",
    clientId: input.clientId,
    eventId: input.eventId,
    actorUid: input.clientId,
    actorRole: "client",
    metadata: { jobId: id, fileCount: manifest.length },
  });
  return { id, ...job };
}