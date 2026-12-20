import "server-only";

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  UploadPartCommand,
  type Part,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ForbiddenError, InvalidEventIdError, requireEventUploadAccess, UnauthorizedError } from "./auth-server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebase-admin";
import { disabledUploadUrl, getR2BucketName, noteDisabledObject, r2Client, r2IsDisabled } from "./r2";

const PRESIGN_SECONDS = 10 * 60;
const SESSION_MS = 24 * 60 * 60 * 1000;
const SINGLE_PUT_MAX = 100 * 1024 * 1024;
const PART_SIZE = 32 * 1024 * 1024;
const MAX_PARTS_PER_REQUEST = 25;
const IMAGE_MAX = 50 * 1024 * 1024;
const VIDEO_MAX = 20 * 1024 * 1024 * 1024;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const ASSET_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FILE_TYPES = {
  "image/jpeg": { extension: "jpg", maxBytes: IMAGE_MAX, kind: "image" },
  "image/png": { extension: "png", maxBytes: IMAGE_MAX, kind: "image" },
  "image/webp": { extension: "webp", maxBytes: IMAGE_MAX, kind: "image" },
  "image/heic": { extension: "heic", maxBytes: IMAGE_MAX, kind: "image" },
  "image/heif": { extension: "heif", maxBytes: IMAGE_MAX, kind: "image" },
  "video/mp4": { extension: "mp4", maxBytes: VIDEO_MAX, kind: "video" },
  "video/quicktime": { extension: "mov", maxBytes: VIDEO_MAX, kind: "video" },
} as const;

type FileType = (typeof FILE_TYPES)[keyof typeof FILE_TYPES];
type ContentType = keyof typeof FILE_TYPES;
type UploadStatus = "pending" | "uploading" | "completed" | "failed" | "aborted";
type UploadMode = "single" | "multipart";

type AssetRecord = {
  eventId: string;
  assetId: string;
  key: string;
  uploadId: string | null;
  mode: UploadMode;
  status: UploadStatus;
  contentType: ContentType;
  extension: string;
  size: number;
  partSize: number | null;
  partCount: number | null;
  originalFilename: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  expiresAt: number;
  failureCode: string | null;
  subGalleryId: string;
  replacesAsset?: boolean;
  previousStorageKey?: string | null;
};

export class UploadRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "UploadRequestError";
    this.status = status;
  }
}

type InitResult = {
  assetId: string;
  status: UploadStatus;
  mode: UploadMode;
  contentType: ContentType;
  size: number;
  partSize: number | null;
  partCount: number | null;
  url?: string;
  expiresIn?: number;
};

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function uploadErrorResponse(error: unknown) {
  if (
    error instanceof UnauthorizedError ||
    error instanceof ForbiddenError ||
    error instanceof InvalidEventIdError ||
    error instanceof UploadRequestError
  ) {
    return json({ error: error.message }, error.status);
  }
  return json({ error: "Upload request failed." }, 500);
}

export async function handleUpload(work: () => Promise<unknown>) {
  try {
    return json(await work());
  } catch (error) {
    return uploadErrorResponse(error);
  }
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new UploadRequestError(400, "Upload details are required.");
  }
}

export async function createUpload(request: Request, body: unknown): Promise<InitResult> {
  const input = parseInitBody(body);
  const access = await requireEventUploadAccess(request, input.eventId);
  const reserved = await reserveAsset(access.user.uid, input);
  let asset = await expireIfNeeded(reserved.asset);
  if (asset.status === "failed" || asset.status === "aborted" || asset.status === "completed") {
    return publicAsset(asset);
  }
  asset = await ensureUploadStarted(asset);
  if (asset.mode === "single") {
    return {
      ...publicAsset(asset),
      url: await presignSingle(asset),
      expiresIn: PRESIGN_SECONDS,
    };
  }
  return publicAsset(asset);
}

export async function presignUploadParts(request: Request, assetId: string, body: unknown) {
  const asset = await loadActiveAsset(request, assetId);
  if (asset.status !== "uploading" || asset.mode !== "multipart" || !asset.uploadId || !asset.partCount || !asset.partSize) {
    throw new UploadRequestError(409, "This upload does not accept parts.");
  }
  const partNumbers = parsePartNumbers(body);
  for (const partNumber of partNumbers) {
    if (partNumber < 1 || partNumber > asset.partCount) {
      throw new UploadRequestError(400, "A part number is outside this upload.");
    }
  }

  const parts = await Promise.all(
    partNumbers.map(async (partNumber) => ({
      partNumber,
      url: await presignPart(asset, partNumber),
    })),
  );
  return { assetId: asset.assetId, parts, expiresIn: PRESIGN_SECONDS };
}

export async function completeUpload(request: Request, assetId: string, body: unknown) {
  const asset = await loadActiveAsset(request, assetId);
  if (asset.status === "completed") return publicAsset(asset);
  if (asset.status !== "uploading") {
    throw new UploadRequestError(409, "This upload can no longer be completed.");
  }

  if (asset.mode === "multipart") {
    await completeMultipart(asset, body);
  }
  await verifyStoredObject(asset);
  const replaced = await markCompleted(asset);
  if (!replaced) {
    await recordStaffUploadCompleted(asset.eventId);
  } else if (replaced.previousStorageKey && replaced.previousStorageKey !== replaced.key) {
    await r2Client
      .send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: replaced.previousStorageKey }))
      .catch(() => undefined);
  }
  return publicAsset({ ...asset, status: "completed" });
}

export async function abortUpload(request: Request, assetId: string) {
  const asset = await loadAuthorizedAsset(request, assetId);
  if (asset.status === "completed") {
    throw new UploadRequestError(409, "Completed uploads cannot be aborted.");
  }
  if (asset.status === "failed") return publicAsset(asset);

  const shouldCleanup = await markAborted(asset);
  if (shouldCleanup || asset.status === "aborted") {
    await abortStorage(asset);
  }
  return publicAsset({ ...asset, status: "aborted" });
}

function parseInitBody(body: unknown) {
  if (!body || typeof body !== "object") {
    throw new UploadRequestError(400, "Upload details are required.");
  }
  const record = body as Record<string, unknown>;
  const eventId = record.eventId;
  const idempotencyKey = record.idempotencyKey;
  const contentType = typeof record.contentType === "string" ? record.contentType.split(";")[0].trim().toLowerCase() : "";
  const contentLength = record.contentLength;
  const subGalleryId =
    typeof record.subGalleryId === "string" && ID_PATTERN.test(record.subGalleryId) ? record.subGalleryId : "main";
  if (typeof eventId !== "string" || !ID_PATTERN.test(eventId)) {
    throw new InvalidEventIdError();
  }
  if (typeof idempotencyKey !== "string" || !ID_PATTERN.test(idempotencyKey)) {
    throw new UploadRequestError(400, "A valid idempotency key is required.");
  }
  if (!isContentType(contentType)) {
    throw new UploadRequestError(400, "This file type is not allowed.");
  }
  if (typeof contentLength !== "number" || !Number.isSafeInteger(contentLength) || contentLength < 1) {
    throw new UploadRequestError(400, "A valid file size is required.");
  }
  const fileType = FILE_TYPES[contentType];
  if (contentLength > fileType.maxBytes) {
    throw new UploadRequestError(400, "File exceeds the maximum upload size.");
  }
  const replaceAssetId =
    typeof record.replaceAssetId === "string" && ASSET_ID_PATTERN.test(record.replaceAssetId) ? record.replaceAssetId : undefined;
  return {
    eventId,
    idempotencyKey,
    contentType,
    contentLength,
    filename: displayFilename(record.filename),
    fileType,
    subGalleryId,
    replaceAssetId,
  };
}

function isContentType(value: string): value is ContentType {
  return Object.prototype.hasOwnProperty.call(FILE_TYPES, value);
}

function displayFilename(value: unknown) {
  if (typeof value !== "string") return "upload";
  const base = value.split(/[/\\]/).pop()?.replace(/[^\w.\- ()]/g, "").trim() ?? "";
  return base.slice(0, 180) || "upload";
}

function assetDocument(eventId: string, assetId: string) {
  return adminDb.collection("events").doc(eventId).collection("assets").doc(assetId);
}

async function reserveAsset(
  uid: string,
  input: {
    eventId: string;
    idempotencyKey: string;
    contentType: ContentType;
    contentLength: number;
    filename: string;
    fileType: FileType;
    subGalleryId: string;
    replaceAssetId?: string;
  },
) {
  const idempotencyRef = adminDb
    .collection("events")
    .doc(input.eventId)
    .collection("uploadIdempotency")
    .doc(input.idempotencyKey);

  return adminDb.runTransaction(async (transaction) => {
    const existing = await transaction.get(idempotencyRef);
    if (existing.exists) {
      const assetId = String(existing.data()?.assetId ?? "");
      const ownerUid = String(existing.data()?.uid ?? "");
      if (ownerUid !== uid || !ASSET_ID_PATTERN.test(assetId)) {
        throw new UploadRequestError(409, "Idempotency key is already in use.");
      }
      const snapshot = await transaction.get(assetDocument(input.eventId, assetId));
      const asset = parseAsset(snapshot.data(), input.eventId, assetId);
      if (!asset || asset.createdBy !== uid || asset.idempotencyKey !== input.idempotencyKey) {
        throw new UploadRequestError(409, "Idempotency key is already in use.");
      }
      if (asset.contentType !== input.contentType || asset.size !== input.contentLength) {
        throw new UploadRequestError(409, "Idempotency key was already used for a different file.");
      }
      return { asset };
    }

    let previousStorageKey: string | null = null;
    let createdAt = Date.now();
    let subGalleryId = input.subGalleryId;
    const assetId = input.replaceAssetId ?? crypto.randomUUID();
    if (input.replaceAssetId) {
      const existingSnap = await transaction.get(assetDocument(input.eventId, assetId));
      if (!existingSnap.exists || existingSnap.data()?.status !== "completed") {
        throw new UploadRequestError(409, "Only completed gallery photos can be replaced.");
      }
      const existingKey = existingSnap.data()?.key;
      if (typeof existingKey !== "string" || !existingKey.length) {
        throw new UploadRequestError(409, "This photo cannot be replaced.");
      }
      previousStorageKey = existingKey;
      createdAt = Number(existingSnap.data()?.createdAt ?? createdAt);
      subGalleryId = String(existingSnap.data()?.subGalleryId ?? subGalleryId);
    }
    const finalReview = input.replaceAssetId
      ? await transaction.get(adminDb.collection("events").doc(input.eventId).collection("finalPhotographs").doc(assetId))
      : null;
    const now = Date.now();
    const mode: UploadMode = input.fileType.kind === "video" && input.contentLength > SINGLE_PUT_MAX ? "multipart" : "single";
    const asset: AssetRecord = {
      eventId: input.eventId,
      assetId,
      key: `events/${input.eventId}/originals/${assetId}.${input.fileType.extension}`,
      uploadId: null,
      mode,
      status: "pending",
      contentType: input.contentType,
      extension: input.fileType.extension,
      size: input.contentLength,
      partSize: mode === "multipart" ? PART_SIZE : null,
      partCount: mode === "multipart" ? Math.ceil(input.contentLength / PART_SIZE) : null,
      originalFilename: input.filename,
      subGalleryId,
      createdBy: uid,
      idempotencyKey: input.idempotencyKey,
      createdAt,
      updatedAt: now,
      completedAt: null,
      expiresAt: now + SESSION_MS,
      failureCode: null,
      ...(input.replaceAssetId ? { replacesAsset: true, previousStorageKey } : {}),
    };
    transaction.set(idempotencyRef, { assetId, uid, createdAt: now });
    transaction.set(assetDocument(input.eventId, assetId), asset);
    transaction.set(
      adminDb.collection("uploadAssets").doc(assetId),
      { eventId: input.eventId, uid, createdAt: input.replaceAssetId ? createdAt : now },
      { merge: true },
    );
    if (finalReview?.exists) {
      transaction.update(finalReview.ref, { state: "needs_review", updatedAt: now });
    }
    return { asset };
  });
}

async function loadAuthorizedAsset(request: Request, assetId: string) {
  if (!ASSET_ID_PATTERN.test(assetId)) {
    throw new UploadRequestError(404, "Upload was not found.");
  }
  const lookup = await adminDb.collection("uploadAssets").doc(assetId).get();
  const eventId = lookup.data()?.eventId;
  const ownerUid = lookup.data()?.uid;
  if (!lookup.exists || typeof eventId !== "string" || typeof ownerUid !== "string") {
    throw new UploadRequestError(404, "Upload was not found.");
  }

  const access = await requireEventUploadAccess(request, eventId);
  if (access.user.uid !== ownerUid) {
    throw new UploadRequestError(404, "Upload was not found.");
  }

  const snapshot = await assetDocument(eventId, assetId).get();
  const asset = parseAsset(snapshot.data(), eventId, assetId);
  if (!asset || asset.createdBy !== access.user.uid) {
    throw new UploadRequestError(404, "Upload was not found.");
  }
  return asset;
}

async function loadActiveAsset(request: Request, assetId: string) {
  const asset = await expireIfNeeded(await loadAuthorizedAsset(request, assetId));
  if (asset.status === "aborted" && asset.failureCode === "expired") {
    throw new UploadRequestError(410, "This upload session has expired.");
  }
  return asset;
}

async function expireIfNeeded(asset: AssetRecord) {
  if ((asset.status !== "pending" && asset.status !== "uploading") || asset.expiresAt > Date.now()) {
    return asset;
  }
  await abortStorage(asset);
  return patchAsset(asset, { status: "aborted", failureCode: "expired" });
}

async function ensureUploadStarted(asset: AssetRecord) {
  if (asset.mode === "single") {
    return asset.status === "uploading" ? asset : patchAsset(asset, { status: "uploading" });
  }
  if (asset.uploadId) {
    return asset.status === "uploading" ? asset : patchAsset(asset, { status: "uploading" });
  }
  try {
    const created = await r2Client.send(
      new CreateMultipartUploadCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
        ContentType: asset.contentType,
      }),
    );
    if (!created.UploadId) throw new Error("Missing multipart upload id.");
    try {
      return await patchAsset(asset, { uploadId: created.UploadId, status: "uploading" });
    } catch {
      await r2Client.send(
        new AbortMultipartUploadCommand({
          Bucket: getR2BucketName(),
          Key: asset.key,
          UploadId: created.UploadId,
        }),
      );
      throw new Error("Could not store the multipart upload.");
    }
  } catch {
    await patchAsset(asset, { status: "failed", failureCode: "storage_init_failed" });
    throw new UploadRequestError(502, "Could not start the upload.");
  }
}

async function presignSingle(asset: AssetRecord) {
  if (r2IsDisabled()) {
    const filename = asset.originalFilename.toLowerCase();
    if (!filename.startsWith("missing-")) {
      noteDisabledObject(asset.key, {
        size: asset.size,
        contentType: asset.contentType,
        mode: filename.startsWith("fail-") ? "fail" : "ok",
      });
    }
    return disabledUploadUrl(asset.key);
  }
  try {
    return await getSignedUrl(
      r2Client,
      new PutObjectCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
        ContentType: asset.contentType,
        ContentLength: asset.size,
      }),
      { expiresIn: PRESIGN_SECONDS },
    );
  } catch {
    throw new UploadRequestError(502, "Could not prepare the upload.");
  }
}

async function presignPart(asset: AssetRecord, partNumber: number) {
  if (!asset.uploadId || !asset.partSize || !asset.partCount) {
    throw new UploadRequestError(409, "This upload does not accept parts.");
  }
  try {
    return await getSignedUrl(
      r2Client,
      new UploadPartCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
        UploadId: asset.uploadId,
        PartNumber: partNumber,
        ContentLength: expectedPartLength(asset, partNumber),
      }),
      { expiresIn: PRESIGN_SECONDS },
    );
  } catch {
    throw new UploadRequestError(502, "Could not prepare the upload.");
  }
}

async function completeMultipart(asset: AssetRecord, body: unknown) {
  if (!asset.uploadId || !asset.partCount) {
    throw new UploadRequestError(409, "This upload does not accept parts.");
  }
  const declared = parseCompletionParts(body, asset.partCount);
  const stored = await listStoredParts(asset);
  if (stored.length !== asset.partCount) {
    throw new UploadRequestError(400, "Upload parts are incomplete.");
  }

  const storedByNumber = new Map<number, { etag: string; size: number }>();
  for (const part of stored) {
    if (!part.PartNumber || !part.ETag || typeof part.Size !== "number") {
      throw new UploadRequestError(400, "Upload parts are incomplete.");
    }
    storedByNumber.set(part.PartNumber, { etag: part.ETag, size: part.Size });
  }

  const completed: { PartNumber: number; ETag: string }[] = [];
  let total = 0;
  for (let partNumber = 1; partNumber <= asset.partCount; partNumber += 1) {
    const found = storedByNumber.get(partNumber);
    const claimed = declared.get(partNumber);
    if (!found || claimed === undefined || (claimed && normalizeEtag(found.etag) !== normalizeEtag(claimed))) {
      throw new UploadRequestError(400, "Upload parts are incomplete.");
    }
    if (found.size !== expectedPartLength(asset, partNumber)) {
      throw new UploadRequestError(400, "Uploaded file does not match the authorized upload.");
    }
    total += found.size;
    completed.push({ PartNumber: partNumber, ETag: found.etag });
  }
  if (total !== asset.size) {
    throw new UploadRequestError(400, "Uploaded file does not match the authorized upload.");
  }

  try {
    await r2Client.send(
      new CompleteMultipartUploadCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
        UploadId: asset.uploadId,
        MultipartUpload: { Parts: completed },
      }),
    );
  } catch {
    await failUpload(asset, "complete_failed");
    throw new UploadRequestError(502, "Could not complete the upload.");
  }
}

async function listStoredParts(asset: AssetRecord) {
  if (!asset.uploadId) return [];
  const parts: Part[] = [];
  let marker: string | undefined;
  do {
    let page;
    try {
      page = await r2Client.send(
        new ListPartsCommand({
          Bucket: getR2BucketName(),
          Key: asset.key,
          UploadId: asset.uploadId,
          PartNumberMarker: marker,
        }),
      );
    } catch {
      throw new UploadRequestError(502, "Could not verify the upload.");
    }
    parts.push(...(page.Parts ?? []));
    marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
  } while (marker);
  return parts;
}

async function verifyStoredObject(asset: AssetRecord) {
  try {
    const head = await r2Client.send(
      new HeadObjectCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
      }),
    );
    const storedType = (head.ContentType ?? "").split(";")[0].trim().toLowerCase();
    if (head.ContentLength !== asset.size || (storedType && storedType !== asset.contentType)) {
      throw new Error("mismatch");
    }
  } catch (error) {
    if (isMissingObject(error)) {
      throw new UploadRequestError(400, "The file has not been uploaded yet.");
    }
    await failUpload(asset, "verification_failed");
    throw new UploadRequestError(400, "Uploaded file does not match the authorized upload.");
  }
}

type ReplaceCleanup = { previousStorageKey: string | null; key: string };

/** Staff uploads must never change client selection lock/completion fields — only media count. */
async function recordStaffUploadCompleted(eventId: string) {
  await adminDb
    .collection("events")
    .doc(eventId)
    .update({ mediaCount: FieldValue.increment(1), updatedAt: Date.now() });
}

async function markCompleted(asset: AssetRecord): Promise<ReplaceCleanup | null> {
  let replaced: ReplaceCleanup | null = null;
  await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(assetDocument(asset.eventId, asset.assetId));
    const current = parseAsset(snapshot.data(), asset.eventId, asset.assetId);
    if (!current) throw new UploadRequestError(404, "Upload was not found.");
    if (current.status === "completed") return;
    if (current.status !== "uploading") {
      throw new UploadRequestError(409, "This upload can no longer be completed.");
    }
    const isReplace = current.replacesAsset === true;
    if (isReplace) {
      replaced = {
        previousStorageKey: current.previousStorageKey ?? null,
        key: current.key,
      };
    }
    transaction.update(assetDocument(asset.eventId, asset.assetId), {
      status: "completed",
      completedAt: Date.now(),
      updatedAt: Date.now(),
      failureCode: null,
      replacesAsset: FieldValue.delete(),
      previousStorageKey: FieldValue.delete(),
    });
  });
  return replaced as ReplaceCleanup | null;
}

async function markAborted(asset: AssetRecord) {
  return adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(assetDocument(asset.eventId, asset.assetId));
    const current = parseAsset(snapshot.data(), asset.eventId, asset.assetId);
    if (!current) throw new UploadRequestError(404, "Upload was not found.");
    if (current.status === "completed") {
      throw new UploadRequestError(409, "Completed uploads cannot be aborted.");
    }
    if (current.status === "aborted" || current.status === "failed") return false;
    transaction.update(assetDocument(asset.eventId, asset.assetId), {
      status: "aborted",
      updatedAt: Date.now(),
      failureCode: null,
    });
    return true;
  });
}

async function failUpload(asset: AssetRecord, failureCode: string) {
  await abortStorage(asset);
  await deleteStoredObject(asset);
  await patchAsset(asset, { status: "failed", failureCode });
}

async function deleteStoredObject(asset: AssetRecord) {
  try {
    await r2Client.send(
      new DeleteObjectCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
      }),
    );
  } catch (error) {
    if (isMissingObject(error)) return;
    throw new UploadRequestError(502, "Could not abort the upload.");
  }
}

async function abortStorage(asset: AssetRecord) {
  try {
    if (asset.mode === "multipart" && asset.uploadId) {
      await r2Client.send(
        new AbortMultipartUploadCommand({
          Bucket: getR2BucketName(),
          Key: asset.key,
          UploadId: asset.uploadId,
        }),
      );
      return;
    }
    await r2Client.send(
      new DeleteObjectCommand({
        Bucket: getR2BucketName(),
        Key: asset.key,
      }),
    );
  } catch (error) {
    if (isMissingObject(error)) return;
    throw new UploadRequestError(502, "Could not abort the upload.");
  }
}

async function patchAsset(asset: AssetRecord, patch: Partial<AssetRecord>) {
  const updatedAt = Date.now();
  await assetDocument(asset.eventId, asset.assetId).update({ ...patch, updatedAt });
  return { ...asset, ...patch, updatedAt };
}

function parsePartNumbers(body: unknown) {
  if (!body || typeof body !== "object" || !Array.isArray((body as { partNumbers?: unknown }).partNumbers)) {
    throw new UploadRequestError(400, "Part numbers are required.");
  }
  const values = (body as { partNumbers: unknown[] }).partNumbers;
  if (values.length < 1 || values.length > MAX_PARTS_PER_REQUEST) {
    throw new UploadRequestError(400, "Request between 1 and 25 part numbers.");
  }
  const partNumbers = values.map((value) => {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      throw new UploadRequestError(400, "Part numbers must be integers.");
    }
    return value;
  });
  if (new Set(partNumbers).size !== partNumbers.length) {
    throw new UploadRequestError(400, "Part numbers must be unique.");
  }
  return partNumbers;
}

function parseCompletionParts(body: unknown, partCount: number) {
  if (!body || typeof body !== "object" || !Array.isArray((body as { parts?: unknown }).parts)) {
    throw new UploadRequestError(400, "Uploaded parts are required.");
  }
  const values = (body as { parts: unknown[] }).parts;
  if (values.length !== partCount) {
    throw new UploadRequestError(400, "Upload parts are incomplete.");
  }
  const parts = new Map<number, string>();
  for (const value of values) {
    if (!value || typeof value !== "object") {
      throw new UploadRequestError(400, "Upload parts are incomplete.");
    }
    const partNumber = (value as { partNumber?: unknown }).partNumber;
    const etag = (value as { etag?: unknown }).etag;
    if (typeof partNumber !== "number" || !Number.isInteger(partNumber)) {
      throw new UploadRequestError(400, "Upload parts are incomplete.");
    }
    if (etag !== undefined && typeof etag !== "string") {
      throw new UploadRequestError(400, "Upload parts are incomplete.");
    }
    if (parts.has(partNumber)) {
      throw new UploadRequestError(400, "Part numbers must be unique.");
    }
    parts.set(partNumber, typeof etag === "string" ? etag.trim() : "");
  }
  return parts;
}

function expectedPartLength(asset: AssetRecord, partNumber: number) {
  if (!asset.partSize || !asset.partCount) {
    throw new UploadRequestError(409, "This upload does not accept parts.");
  }
  if (partNumber < asset.partCount) return asset.partSize;
  return asset.size - asset.partSize * (asset.partCount - 1);
}

function normalizeEtag(etag: string) {
  return etag.trim().replaceAll('"', "");
}

function publicAsset(asset: AssetRecord): InitResult {
  return {
    assetId: asset.assetId,
    status: asset.status,
    mode: asset.mode,
    contentType: asset.contentType,
    size: asset.size,
    partSize: asset.partSize,
    partCount: asset.partCount,
  };
}

function parseAsset(data: FirebaseFirestore.DocumentData | undefined, eventId: string, assetId: string): AssetRecord | null {
  if (!data) return null;
  const contentType = data.contentType;
  if (typeof contentType !== "string" || !isContentType(contentType)) return null;
  const fileType = FILE_TYPES[contentType];
  const mode = data.mode;
  const status = data.status;
  const size = data.size;
  const extension = data.extension;
  const key = data.key;
  const createdBy = data.createdBy;
  const idempotencyKey = data.idempotencyKey;
  if (data.eventId !== eventId || data.assetId !== assetId) return null;
  if (mode !== "single" && mode !== "multipart") return null;
  if (!isStatus(status)) return null;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > fileType.maxBytes) return null;
  if (extension !== fileType.extension || typeof createdBy !== "string" || createdBy.length === 0) return null;
  if (typeof idempotencyKey !== "string" || !ID_PATTERN.test(idempotencyKey)) return null;
  if (key !== `events/${eventId}/originals/${assetId}.${extension}`) return null;

  const uploadId = data.uploadId;
  const partSize = data.partSize;
  const partCount = data.partCount;
  if (mode === "single") {
    if (uploadId !== null || partSize !== null || partCount !== null || size > SINGLE_PUT_MAX) return null;
  } else {
    if (size <= SINGLE_PUT_MAX || partSize !== PART_SIZE) return null;
    if (partCount !== Math.ceil(size / PART_SIZE)) return null;
    if (uploadId !== null && (typeof uploadId !== "string" || uploadId.length === 0)) return null;
  }

  const createdAt = data.createdAt;
  const updatedAt = data.updatedAt;
  const expiresAt = data.expiresAt;
  const completedAt = data.completedAt;
  const failureCode = data.failureCode;
  if (!Number.isSafeInteger(createdAt) || !Number.isSafeInteger(updatedAt) || !Number.isSafeInteger(expiresAt)) return null;
  if (completedAt !== null && !Number.isSafeInteger(completedAt)) return null;
  if (failureCode !== null && typeof failureCode !== "string") return null;
  if (typeof data.originalFilename !== "string") return null;

  const subGalleryId = typeof data.subGalleryId === "string" ? data.subGalleryId : "main";
  const replacesAsset = data.replacesAsset === true ? true : undefined;
  const previousStorageKey =
    typeof data.previousStorageKey === "string" && data.previousStorageKey.length > 0 ? data.previousStorageKey : null;

  return {
    eventId,
    assetId,
    key,
    uploadId: uploadId === null ? null : String(uploadId),
    mode,
    status,
    contentType,
    extension,
    size,
    partSize: partSize === null ? null : PART_SIZE,
    partCount: partCount === null ? null : partCount,
    originalFilename: data.originalFilename,
    createdBy,
    idempotencyKey,
    createdAt,
    updatedAt,
    completedAt,
    expiresAt,
    failureCode,
    subGalleryId,
    ...(replacesAsset ? { replacesAsset: true, previousStorageKey } : {}),
  };
}

function isStatus(value: unknown): value is UploadStatus {
  return value === "pending" || value === "uploading" || value === "completed" || value === "failed" || value === "aborted";
}

function isMissingObject(error: unknown) {
  if (typeof error !== "object" || error === null || !("name" in error)) return false;
  const name = String((error as { name: unknown }).name);
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  return name === "NotFound" || name === "NoSuchKey" || name === "NoSuchUpload" || code === "NotFound" || code === "NoSuchKey" || code === "NoSuchUpload";
}
