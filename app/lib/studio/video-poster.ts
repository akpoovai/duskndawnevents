import "server-only";

import { spawn } from "node:child_process";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { ForbiddenError } from "../auth-server";
import { adminDb } from "../firebase-admin";
import { parsePreviewWidth } from "../gallery-thumbnail";
import { assertClientGalleryUnlocked, currentSession, PlatformError } from "../platform";
import { getR2BucketName, r2Client, r2IsDisabled } from "../r2";
import { isMissingStorageObject } from "../r2-delete";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

async function posterSource(request: Request, assetId: string) {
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
  if (!contentType.startsWith("video/")) {
    throw new PlatformError(400, "This file cannot be previewed as a video.");
  }
  if (session.role !== "client" && session.role !== "staff" && session.role !== "owner") {
    throw new ForbiddenError("This account does not have portal access.");
  }
  return { key };
}

async function assertStored(key: string) {
  try {
    await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  } catch (error) {
    if (isMissingStorageObject(error)) throw new PlatformError(404, "Media was not found.");
    throw new PlatformError(503, "The video file could not be opened.");
  }
}

async function extractFrame(key: string) {
  const url = await getSignedUrl(
    r2Client,
    new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }),
    { expiresIn: 60 },
  );
  return await new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-ss", "0.1", "-i", url, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("timeout"));
    }, 8000);
    child.stdout.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const body = Buffer.concat(chunks);
      if (code === 0 && body.byteLength > 32) resolve(body);
      else reject(new Error("extract"));
    });
  });
}

async function generatedPoster(width: number) {
  const height = Math.max(Math.round(width * 0.5625), 1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" fill="#2b2926"/>
    <polygon points="${Math.round(width * 0.42)},${Math.round(height * 0.32)} ${Math.round(width * 0.42)},${Math.round(height * 0.68)} ${Math.round(width * 0.68)},${Math.round(height * 0.5)}" fill="#f3f1ec"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
}

async function resizedPoster(frame: Buffer | null, width: number) {
  try {
    const image = frame ? sharp(frame, { failOn: "none" }).rotate() : sharp(await generatedPoster(width));
    const body = await image
      .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    return body;
  } catch {
    throw new PlatformError(503, "The video thumbnail could not be created.");
  }
}

export async function mediaPoster(request: Request, assetId: string) {
  const width = parsePreviewWidth(new URL(request.url).searchParams.get("w"));
  const source = await posterSource(request, assetId);
  await assertStored(source.key);
  let frame: Buffer | null = null;
  let kind: "extracted" | "generated" = "generated";
  if (!r2IsDisabled()) {
    try {
      frame = await extractFrame(source.key);
      kind = "extracted";
    } catch {
      frame = null;
      kind = "generated";
    }
  }
  const body = await resizedPoster(frame, width);
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Video-Poster": kind,
      "X-Video-Poster-Width": String(width),
    },
  });
}
