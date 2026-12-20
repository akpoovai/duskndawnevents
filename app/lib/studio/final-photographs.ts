import "server-only";

import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { adminDb } from "../firebase-admin";
import { PlatformError } from "../platform";
import { getR2BucketName, r2Client } from "../r2";
import { isMissingStorageObject } from "../r2-delete";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export type FinalPhotoState = "current" | "needs_review";

export type FinalPhotographRecord = {
  assetId: string;
  storageKey: string;
  completionTime: number;
  fileSize: number;
  fileType: string;
  state: FinalPhotoState;
  filename: string;
  includedAt: number;
  includedBy: string;
};

export type FinalPhotographView = FinalPhotographRecord & {
  deliverable: boolean;
  needsReview: boolean;
};

function referenceDoc(eventId: string, assetId: string) {
  return adminDb.collection("events").doc(eventId).collection("finalPhotographs").doc(assetId);
}

function assetDoc(eventId: string, assetId: string) {
  return adminDb.collection("events").doc(eventId).collection("assets").doc(assetId);
}

function readReference(assetId: string, data: FirebaseFirestore.DocumentData | undefined): FinalPhotographRecord | null {
  if (!data) return null;
  const storageKey = typeof data.storageKey === "string" ? data.storageKey : "";
  const fileType = typeof data.fileType === "string" ? data.fileType : "";
  const completionTime = data.completionTime;
  const fileSize = data.fileSize;
  const state = data.state === "needs_review" ? "needs_review" : data.state === "current" ? "current" : null;
  if (!storageKey || !fileType || state === null) return null;
  if (!Number.isSafeInteger(completionTime) || !Number.isSafeInteger(fileSize)) return null;
  return {
    assetId,
    storageKey,
    completionTime,
    fileSize,
    fileType,
    state,
    filename: typeof data.filename === "string" && data.filename ? data.filename : "Photograph",
    includedAt: Number.isSafeInteger(data.includedAt) ? data.includedAt : 0,
    includedBy: typeof data.includedBy === "string" ? data.includedBy : "",
  };
}

function matchesAsset(
  reference: FinalPhotographRecord,
  asset: FirebaseFirestore.DocumentData | undefined,
) {
  if (!asset || asset.status !== "completed") return false;
  return (
    reference.state === "current" &&
    asset.key === reference.storageKey &&
    asset.completedAt === reference.completionTime &&
    asset.size === reference.fileSize &&
    asset.contentType === reference.fileType
  );
}

async function assertStoredPhotograph(key: string, size: number, contentType: string) {
  try {
    const head = await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    const storedType = (head.ContentType ?? "").split(";")[0].trim().toLowerCase();
    if (
      (typeof head.ContentLength === "number" && head.ContentLength !== size) ||
      (storedType && storedType !== contentType)
    ) {
      throw new PlatformError(400, "This photograph could not be found in storage.");
    }
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    if (isMissingStorageObject(error)) throw new PlatformError(400, "This photograph could not be found in storage.");
    throw new PlatformError(503, "This photograph could not be verified. It was not added to the final photographs.");
  }
}

export async function listFinalPhotographs(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("finalPhotographs").get();
  const photographs = await Promise.all(
    snapshot.docs.map(async (doc) => {
      const reference = readReference(doc.id, doc.data());
      const asset = await assetDoc(eventId, doc.id).get();
      const assetData = asset.data();
      const filename = String(assetData?.originalFilename ?? reference?.filename ?? "Photograph");
      if (!reference) {
        return {
          assetId: doc.id,
          storageKey: "",
          completionTime: 0,
          fileSize: 0,
          fileType: "",
          state: "needs_review" as const,
          filename,
          includedAt: 0,
          includedBy: "",
          deliverable: false,
          needsReview: true,
        };
      }
      const deliverable = matchesAsset(reference, assetData);
      return {
        ...reference,
        filename,
        deliverable,
        needsReview: !deliverable,
      };
    }),
  );
  photographs.sort((a, b) => b.includedAt - a.includedAt || a.filename.localeCompare(b.filename));
  const readyCount = photographs.filter((photo) => photo.deliverable).length;
  return {
    count: photographs.length,
    readyCount,
    reviewCount: photographs.length - readyCount,
    photographs,
  };
}

export async function includeFinalPhotograph(eventId: string, assetId: string, actorUid: string) {
  if (!ID_PATTERN.test(assetId)) throw new PlatformError(400, "A valid photograph is required.");
  const assetSnap = await assetDoc(eventId, assetId).get();
  if (!assetSnap.exists) throw new PlatformError(404, "Photograph was not found.");
  const asset = assetSnap.data() ?? {};
  if (asset.status !== "completed") throw new PlatformError(400, "Only a completed photograph can be included.");
  const fileType = String(asset.contentType ?? "");
  if (!IMAGE_TYPES.has(fileType)) throw new PlatformError(400, "Only a photograph can be included.");
  const storageKey = typeof asset.key === "string" ? asset.key : "";
  const completionTime = asset.completedAt;
  const fileSize = asset.size;
  if (!storageKey || !Number.isSafeInteger(completionTime) || !Number.isSafeInteger(fileSize) || fileSize < 1) {
    throw new PlatformError(400, "Only a completed photograph can be included.");
  }
  await assertStoredPhotograph(storageKey, fileSize, fileType);

  const ref = referenceDoc(eventId, assetId);
  const existingSnap = await ref.get();
  const existing = readReference(assetId, existingSnap.data());
  if (
    existing &&
    existing.state === "current" &&
    existing.storageKey === storageKey &&
    existing.completionTime === completionTime &&
    existing.fileSize === fileSize &&
    existing.fileType === fileType
  ) {
    return { photograph: { ...existing, deliverable: true, needsReview: false }, duplicate: true as const };
  }

  const now = Date.now();
  const photograph: FinalPhotographRecord = {
    assetId,
    storageKey,
    completionTime,
    fileSize,
    fileType,
    state: "current",
    filename: String(asset.originalFilename ?? "Photograph"),
    includedAt: now,
    includedBy: actorUid,
  };
  await ref.set(photograph);
  return { photograph: { ...photograph, deliverable: true, needsReview: false }, duplicate: false as const };
}

export type FinalDownloadFile = {
  assetId: string;
  storageKey: string;
  filename: string;
  fileType: string;
  fileSize: number;
};

export type ExcludedFinalDownload = {
  assetId: string;
  filename: string;
  reason: "stale" | "missing" | "invalid";
};

export async function finalPhotographDownloadIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("finalPhotographs").get();
  const ids = new Set<string>();
  for (const doc of snapshot.docs) {
    const reference = readReference(doc.id, doc.data());
    const asset = await assetDoc(eventId, doc.id).get();
    if (reference && matchesAsset(reference, asset.data())) ids.add(doc.id);
  }
  return ids;
}

export async function prepareFinalDownloadSet(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("finalPhotographs").get();
  const seen = new Set<string>();
  const candidates: FinalDownloadFile[] = [];
  const excluded: ExcludedFinalDownload[] = [];

  for (const doc of snapshot.docs) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    const reference = readReference(doc.id, doc.data());
    const assetSnap = await assetDoc(eventId, doc.id).get();
    const asset = assetSnap.data();
    const filename = String(asset?.originalFilename ?? reference?.filename ?? "Photograph");
    if (!reference) {
      excluded.push({ assetId: doc.id, filename, reason: "invalid" });
      continue;
    }
    if (!matchesAsset(reference, asset)) {
      excluded.push({ assetId: doc.id, filename, reason: "stale" });
      continue;
    }
    candidates.push({
      assetId: doc.id,
      storageKey: reference.storageKey,
      filename,
      fileType: reference.fileType,
      fileSize: reference.fileSize,
    });
  }

  const files: FinalDownloadFile[] = [];
  for (const candidate of candidates) {
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: candidate.storageKey }));
      files.push(candidate);
    } catch (error) {
      if (isMissingStorageObject(error)) {
        excluded.push({ assetId: candidate.assetId, filename: candidate.filename, reason: "missing" });
        continue;
      }
      throw new PlatformError(503, "The photographs could not be verified. No download links were created.");
    }
  }

  return { files, excluded };
}

export async function removeFinalPhotograph(eventId: string, assetId: string) {
  if (!ID_PATTERN.test(assetId)) throw new PlatformError(400, "A valid photograph is required.");
  const ref = referenceDoc(eventId, assetId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new PlatformError(404, "This photograph is not in the final set.");
  await ref.delete();
  const asset = await assetDoc(eventId, assetId).get();
  return { removed: true, galleryFileKept: asset.exists };
}
