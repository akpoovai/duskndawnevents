import "server-only";

import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { adminDb } from "../firebase-admin";
import { parsePreviewWidth } from "../gallery-thumbnail";
import { PlatformError } from "../platform";
import { getR2BucketName, r2Client, r2IsDisabled } from "../r2";
import { isMissingStorageObject } from "../r2-delete";
import { requireClientAlbum } from "./album-projects";
import { requireClientSession, requireStaffSession } from "./session";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

async function readOriginal(key: string) {
  if (r2IsDisabled()) {
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    } catch (error) {
      if (isMissingStorageObject(error)) throw new PlatformError(404, "The album image could not be opened.");
      throw new PlatformError(503, "The album image could not be opened.");
    }
    return null;
  }

  try {
    const object = await r2Client.send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    if (!object.Body) throw new PlatformError(503, "The album image could not be opened.");
    return Buffer.from(await object.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    if (isMissingStorageObject(error)) throw new PlatformError(404, "The album image could not be opened.");
    throw new PlatformError(503, "The album image could not be opened.");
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
    throw new PlatformError(503, "The album page preview could not be created.");
  }
}

async function previewSource(albumId: string, pageId: string) {
  if (!ID_PATTERN.test(albumId) || !ID_PATTERN.test(pageId)) {
    throw new PlatformError(404, "Album page was not found.");
  }
  const snap = await adminDb.collection("albumProjects").doc(albumId).collection("pages").doc(pageId).get();
  const key = snap.data()?.imageKey;
  const contentType = String(snap.data()?.contentType ?? "image/jpeg");
  if (!snap.exists || typeof key !== "string" || !key) {
    throw new PlatformError(404, "Album page was not found.");
  }
  if (!contentType.startsWith("image/")) {
    throw new PlatformError(400, "This file cannot be previewed as a photograph.");
  }
  return { key, contentType };
}

export async function albumPagePreview(request: Request, albumId: string, pageId: string, area: "admin" | "client") {
  if (area === "client") {
    const session = await requireClientSession(request);
    await requireClientAlbum(albumId, session.uid);
  } else {
    await requireStaffSession(request);
    const album = await adminDb.collection("albumProjects").doc(albumId).get();
    if (!album.exists) throw new PlatformError(404, "Album was not found.");
  }

  const width = parsePreviewWidth(new URL(request.url).searchParams.get("w"));
  const source = await previewSource(albumId, pageId);
  const original = await readOriginal(source.key);
  const preview = await resizedPreview(original, width, source.contentType);
  return new Response(new Uint8Array(preview.body), {
    status: 200,
    headers: {
      "Content-Type": preview.contentType,
      "Cache-Control": "private, no-store",
      "X-Album-Preview": "resized",
      "X-Album-Preview-Width": String(width),
    },
  });
}
