import "server-only";

import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { ForbiddenError } from "../auth-server";
import { adminDb } from "../firebase-admin";
import { clampThumbnailWidth, parsePreviewWidth } from "../gallery-thumbnail";
import { assertClientGalleryUnlocked, currentSession, PlatformError, readJson } from "../platform";
import { mapConcurrent } from "../gallery-thumb-load";
import { getR2BucketName, r2Client, r2IsDisabled } from "../r2";
import { isMissingStorageObject } from "../r2-delete";
import {
  previewRenderCacheKey,
  readCachedPreview,
  writeCachedPreview,
} from "./preview-render-cache";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

async function previewSource(request: Request, assetId: string) {
  const session = await currentSession(request);
  if (!ID_PATTERN.test(assetId)) throw new PlatformError(404, "Media was not found.");
  const lookup = await adminDb.collection("uploadAssets").doc(assetId).get();
  const eventId = lookup.data()?.eventId;
  if (!lookup.exists || typeof eventId !== "string") throw new PlatformError(404, "Media was not found.");
  const eventSnap = await adminDb.collection("events").doc(eventId).get();
  if (!eventSnap.exists) throw new PlatformError(404, "Media was not found.");
  const event = eventSnap.data() ?? {};
  if (session.role === "client" && event.clientId !== session.uid) throw new PlatformError(404, "Media was not found.");
  if (session.role === "client") {
    const { assertClientGalleryNotExpired } = await import("./gallery-expiry");
    assertClientGalleryNotExpired({ galleryExpiryDate: String(event.galleryExpiryDate ?? "") });
    assertClientGalleryUnlocked({ selectionsLocked: event.selectionsLocked === true });
  }
  const asset = await adminDb.collection("events").doc(eventId).collection("assets").doc(assetId).get();
  const key = asset.data()?.key;
  const contentType = String(asset.data()?.contentType ?? "");
  if (!asset.exists || asset.data()?.status !== "completed" || typeof key !== "string") {
    throw new PlatformError(404, "Media was not found.");
  }
  if (!contentType.startsWith("image/")) {
    throw new PlatformError(400, "This file cannot be previewed as a photograph.");
  }
  if (session.role !== "client" && session.role !== "staff" && session.role !== "owner") {
    throw new ForbiddenError("This account does not have portal access.");
  }
  const updatedAt = asset.data()?.updatedAt;
  const revision = typeof updatedAt === "number" && Number.isFinite(updatedAt) ? String(updatedAt) : key;
  return { key, contentType, revision };
}

async function buildPreviewResponse(key: string, contentType: string, width: number, revision: string) {
  const cacheKey = previewRenderCacheKey(key, width, revision);
  const cached = readCachedPreview(cacheKey);
  if (cached) {
    return {
      body: cached.body,
      contentType: cached.contentType,
      fallback: cached.fallback === true,
    };
  }
  const original = await readOriginal(key);
  const preview = await resizedPreview(original, width, contentType);
  writeCachedPreview(cacheKey, preview);
  return preview;
}

async function readOriginal(key: string) {
  if (r2IsDisabled()) {
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    } catch (error) {
      if (isMissingStorageObject(error)) throw new PlatformError(404, "Media was not found.");
      throw new PlatformError(503, "The photo file could not be opened.");
    }
    return null;
  }

  try {
    const object = await r2Client.send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    if (!object.Body) throw new PlatformError(503, "The photo file could not be opened.");
    return Buffer.from(await object.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    if (isMissingStorageObject(error)) throw new PlatformError(404, "Media was not found.");
    throw new PlatformError(503, "The photo file could not be opened.");
  }
}

async function resizedPreview(original: Buffer | null, width: number, contentType: string) {
  try {
    const image = original
      ? sharp(original, { failOn: "none" }).rotate()
      : sharp({
          create: {
            width: Math.max(width, 1),
            height: Math.max(Math.round(width * 1.25), 1),
            channels: 3,
            background: "#d9d3c7",
          },
        });
    const pipeline = image.resize({
      width,
      height: width,
      fit: "inside",
      withoutEnlargement: true,
    });
    if (contentType === "image/png" || contentType === "image/webp") {
      const body = await pipeline.webp({ quality: 82 }).toBuffer();
      return { body, contentType: "image/webp" };
    }
    const body = await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return { body, contentType: "image/jpeg" };
  } catch {
    if (!original) throw new PlatformError(503, "The photograph preview could not be created.");
    return { body: original, contentType, fallback: true };
  }
}

export async function mediaPreview(request: Request, assetId: string) {
  const width = parsePreviewWidth(new URL(request.url).searchParams.get("w"));
  const source = await previewSource(request, assetId);
  const preview = await buildPreviewResponse(source.key, source.contentType, width, source.revision);
  return new Response(new Uint8Array(preview.body), {
    status: 200,
    headers: {
      "Content-Type": preview.contentType,
      "Cache-Control": "private, no-store",
      "X-Lightbox-Preview": preview.fallback ? "fallback" : "resized",
      "X-Lightbox-Width": String(width),
    },
  });
}

const PREVIEW_BATCH_LIMIT = 24;

type PreviewBatchItem =
  | { assetId: string; contentType: string; preview: string; fallback: boolean }
  | { assetId: string; error: string };

function missingPreview(assetId: string): PreviewBatchItem {
  return { assetId, error: "Media was not found." };
}

export async function mediaPreviewBatch(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "client" && session.role !== "staff" && session.role !== "owner") {
    throw new ForbiddenError("This account does not have portal access.");
  }
  const body = await readJson(request);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Preview details are required.");
  const record = body as { assetIds?: unknown; width?: unknown };
  if (!Array.isArray(record.assetIds) || record.assetIds.length === 0) {
    throw new PlatformError(400, "Preview photographs are required.");
  }
  if (record.assetIds.length > PREVIEW_BATCH_LIMIT) {
    throw new PlatformError(400, "Too many photographs were requested.");
  }
  const assetIds: string[] = [];
  for (const value of record.assetIds) {
    if (typeof value !== "string" || !ID_PATTERN.test(value)) throw new PlatformError(400, "Preview photographs are required.");
    if (!assetIds.includes(value)) assetIds.push(value);
  }
  const width = clampThumbnailWidth(typeof record.width === "number" ? record.width : Number(record.width));

  const lookups = await adminDb.getAll(...assetIds.map((assetId) => adminDb.collection("uploadAssets").doc(assetId)));
  const eventIds = [
    ...new Set(
      lookups
        .map((lookup) => lookup.data()?.eventId)
        .filter((eventId): eventId is string => typeof eventId === "string" && eventId.length > 0),
    ),
  ];
  const eventSnaps = eventIds.length
    ? await adminDb.getAll(...eventIds.map((eventId) => adminDb.collection("events").doc(eventId)))
    : [];
  const events = new Map(eventSnaps.map((snap) => [snap.id, snap]));

  const authorized: { assetId: string; eventId: string }[] = [];
  const items: PreviewBatchItem[] = [];
  for (const [index, assetId] of assetIds.entries()) {
    const lookup = lookups[index];
    const eventId = lookup?.data()?.eventId;
    if (!lookup?.exists || typeof eventId !== "string") {
      items.push(missingPreview(assetId));
      continue;
    }
    const eventSnap = events.get(eventId);
    if (!eventSnap?.exists) {
      items.push(missingPreview(assetId));
      continue;
    }
    const event = eventSnap.data() ?? {};
    if (session.role === "client" && event.clientId !== session.uid) {
      items.push(missingPreview(assetId));
      continue;
    }
    if (session.role === "client") {
      try {
        const { assertClientGalleryNotExpired } = await import("./gallery-expiry");
        assertClientGalleryNotExpired({ galleryExpiryDate: String(event.galleryExpiryDate ?? "") });
        assertClientGalleryUnlocked({ selectionsLocked: event.selectionsLocked === true });
      } catch (error) {
        const message = error instanceof Error ? error.message : "This gallery is not available.";
        items.push({ assetId, error: message });
        continue;
      }
    }
    authorized.push({ assetId, eventId });
  }

  const assetSnaps = authorized.length
    ? await adminDb.getAll(
        ...authorized.map((item) => adminDb.collection("events").doc(item.eventId).collection("assets").doc(item.assetId)),
      )
    : [];

  const batchRows = await mapConcurrent(
    authorized.map((item, index) => ({ item, asset: assetSnaps[index] })),
    4,
    async ({ item, asset }) => {
      const key = asset?.data()?.key;
      const contentType = String(asset?.data()?.contentType ?? "");
      if (!asset?.exists || asset.data()?.status !== "completed" || typeof key !== "string") {
        return missingPreview(item.assetId);
      }
      if (!contentType.startsWith("image/")) {
        return { assetId: item.assetId, error: "This file cannot be previewed as a photograph." } satisfies PreviewBatchItem;
      }
      const updatedAt = asset.data()?.updatedAt;
      const revision = typeof updatedAt === "number" && Number.isFinite(updatedAt) ? String(updatedAt) : key;
      try {
        const preview = await buildPreviewResponse(key, contentType, width, revision);
        return {
          assetId: item.assetId,
          contentType: preview.contentType,
          preview: Buffer.from(preview.body).toString("base64"),
          fallback: preview.fallback === true,
        } satisfies PreviewBatchItem;
      } catch (error) {
        const message = error instanceof PlatformError ? error.message : "The photograph preview could not be created.";
        return { assetId: item.assetId, error: message } satisfies PreviewBatchItem;
      }
    },
  );
  items.push(...batchRows);

  const order = new Map(assetIds.map((assetId, index) => [assetId, index]));
  items.sort((a, b) => (order.get(a.assetId) ?? 0) - (order.get(b.assetId) ?? 0));
  return Response.json(
    { items, width },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
