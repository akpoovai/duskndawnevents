import "server-only";

import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { adminDb } from "../firebase-admin";
import { getR2BucketName, r2Client, r2IsDisabled } from "../r2";
import { ForbiddenError } from "../auth-server";
import { assertClientGalleryUnlocked, clientDownloadPermitted, eventFrom } from "../platform";
import { logActivity } from "./activity";
import { prepareSelectedDownloadSet, type ExcludedSelectedDownload } from "./selection-downloads";

export type DownloadJob = {
  id: string;
  eventId: string;
  clientId: string;
  type: "final" | "selected" | "gallery" | "sub_gallery";
  subGalleryId: string | null;
  status: "ready" | "failed";
  manifest: { assetId: string; url: string; filename: string }[];
  excluded: ExcludedSelectedDownload[];
  createdAt: number;
  expiresAt: number;
  error: string | null;
};

async function signedDownloadUrl(key: string, filename: string) {
  const safeName = filename.replace(/[^\w.\- ()]/g, "") || "download";
  if (r2IsDisabled()) return `http://127.0.0.1:0/${key}`;
  return getSignedUrl(
    r2Client,
    new GetObjectCommand({
      Bucket: getR2BucketName(),
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
    }),
    { expiresIn: 3600 },
  );
}

export async function createDownloadJob(input: { eventId: string; clientId: string }) {
  const eventRef = adminDb.collection("events").doc(input.eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) throw new ForbiddenError("Event was not found.");
  const event = eventFrom(input.eventId, eventSnap.data() ?? {});
  if (event.clientId !== input.clientId) throw new ForbiddenError("Event was not found.");
  const { assertClientGalleryNotExpired } = await import("./gallery-expiry");
  assertClientGalleryNotExpired(event);
  assertClientGalleryUnlocked(event);
  if (!clientDownloadPermitted(event)) {
    throw new ForbiddenError("Download permission has not been approved for this gallery.");
  }
  const prepared = await prepareSelectedDownloadSet(input.eventId);
  const manifest = await Promise.all(
    prepared.files.map(async (file) => ({
      assetId: file.assetId,
      filename: file.filename.replace(/[^\w.\- ()]/g, "") || "download",
      url: await signedDownloadUrl(file.storageKey, file.filename),
    })),
  );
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
    type: "selected" as const,
    subGalleryId: null,
    status: "ready" as const,
    manifest,
    excluded: prepared.excluded,
    createdAt: now,
    expiresAt: now + 24 * 60 * 60 * 1000,
    error:
      manifest.length > 500
        ? "More than 500 photographs: download in batches. Server-side ZIP is not used."
        : null,
    message:
      manifest.length === 0
        ? "There are no approved selected photographs available for download."
        : prepared.excluded.length > 0
          ? "Some photographs were left out because they are no longer approved for download."
          : null,
  };
  await adminDb.collection("downloadJobs").doc(id).set(job);
  await logActivity({
    type: "download_gallery",
    clientId: input.clientId,
    eventId: input.eventId,
    actorUid: input.clientId,
    actorRole: "client",
    metadata: { jobId: id, fileCount: manifest.length },
  });
  return { id, ...job };
}