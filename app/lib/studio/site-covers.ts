import "server-only";

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { portfolioCategories } from "../../content/site";
import { serviceOfferings } from "../../content/services";
import { adminDb } from "../firebase-admin";
import { PlatformError } from "../platform";
import { getR2BucketName, noteDisabledObject, r2Client, r2IsDisabled } from "../r2";
import { isMissingStorageObject } from "../r2-delete";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE = 50 * 1024 * 1024;
const COVER_DOC = "covers";

export type CoverSection = {
  id: string;
  group: "portfolio" | "package";
  label: string;
  fallbackSrc: string;
  alt: string;
};

export type CoverRecord = {
  key: string;
  contentType: string;
  updatedAt: number;
};

export function coverSections(): CoverSection[] {
  return [
    ...portfolioCategories.map((category) => ({
      id: `portfolio-${category.slug}`,
      group: "portfolio" as const,
      label: category.label,
      fallbackSrc: category.photos[0]?.src ?? "",
      alt: category.photos[0]?.alt ?? category.label,
    })),
    ...serviceOfferings.map((service) => ({
      id: `package-${service.slug}`,
      group: "package" as const,
      label: service.name,
      fallbackSrc: service.image.src,
      alt: service.image.alt,
    })),
  ];
}

function sectionById(sectionId: string) {
  return coverSections().find((section) => section.id === sectionId) ?? null;
}

function coversRef() {
  return adminDb.collection("siteContent").doc(COVER_DOC);
}

export async function readCoverMap() {
  const snap = await coversRef().get();
  const data = snap.data() ?? {};
  const covers: Record<string, CoverRecord> = {};
  for (const section of coverSections()) {
    const row = data[section.id];
    if (!row || typeof row !== "object") continue;
    const key = String((row as { key?: unknown }).key ?? "");
    if (!key.startsWith("site-covers/")) continue;
    covers[section.id] = {
      key,
      contentType: String((row as { contentType?: unknown }).contentType ?? "image/jpeg"),
      updatedAt: Number((row as { updatedAt?: unknown }).updatedAt ?? 0),
    };
  }
  return covers;
}

export function publicCoverSrc(sectionId: string, fallback: string, covers: Record<string, CoverRecord>) {
  const cover = covers[sectionId];
  if (!cover) return fallback;
  return `/api/site-covers/${encodeURIComponent(sectionId)}`;
}

export async function listCoverSectionsForStaff() {
  const covers = await readCoverMap();
  return coverSections().map((section) => ({
    ...section,
    src: publicCoverSrc(section.id, section.fallbackSrc, covers),
    custom: Boolean(covers[section.id]),
    updatedAt: covers[section.id]?.updatedAt ?? 0,
  }));
}

export async function presignCoverUpload(sectionId: string, contentType: string, size: number) {
  const section = sectionById(sectionId);
  if (!section) throw new PlatformError(404, "That cover photo section was not found.");
  if (!IMAGE_TYPES.has(contentType)) throw new PlatformError(400, "Use a JPEG, PNG, or WebP photograph.");
  if (!Number.isFinite(size) || size < 1 || size > MAX_IMAGE) throw new PlatformError(400, "Use a photograph smaller than 50 MB.");
  const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  const key = `site-covers/${section.id}/upload-${Date.now()}.${extension}`;
  if (r2IsDisabled()) {
    noteDisabledObject(key, { size, contentType, mode: "ok" });
    return { uploadUrl: `http://127.0.0.1:0/${key}`, key, contentType };
  }
  const uploadUrl = await getSignedUrl(
    r2Client,
    new PutObjectCommand({ Bucket: getR2BucketName(), Key: key, ContentType: contentType, ContentLength: size }),
    { expiresIn: 600 },
  );
  return { uploadUrl, key, contentType };
}

export async function completeCoverUpload(sectionId: string, key: string) {
  const section = sectionById(sectionId);
  if (!section) throw new PlatformError(404, "That cover photo section was not found.");
  if (!key.startsWith(`site-covers/${section.id}/`)) throw new PlatformError(400, "The photograph has not been uploaded yet.");
  try {
    await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  } catch (error) {
    if (isMissingStorageObject(error)) throw new PlatformError(400, "The photograph has not been uploaded yet.");
    throw new PlatformError(503, "The photograph could not be verified.");
  }

  let storedKey = key;
  let contentType = "image/jpeg";
  if (!r2IsDisabled()) {
    const object = await r2Client.send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    if (!object.Body) throw new PlatformError(503, "The photograph could not be opened.");
    const original = Buffer.from(await object.Body.transformToByteArray());
    const processed = await sharp(original, { failOn: "none" }).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    storedKey = `site-covers/${section.id}.jpg`;
    contentType = "image/jpeg";
    await r2Client.send(
      new PutObjectCommand({
        Bucket: getR2BucketName(),
        Key: storedKey,
        Body: processed,
        ContentType: contentType,
      }),
    );
  } else {
    storedKey = key;
    contentType = "image/jpeg";
    noteDisabledObject(storedKey, { size: 1200, contentType, mode: "ok" });
  }

  const updatedAt = Date.now();
  await coversRef().set(
    {
      [section.id]: { key: storedKey, contentType, updatedAt },
    },
    { merge: true },
  );
  return {
    id: section.id,
    src: publicCoverSrc(section.id, section.fallbackSrc, { [section.id]: { key: storedKey, contentType, updatedAt } }),
    updatedAt,
  };
}

export async function readPublicCover(sectionId: string) {
  const section = sectionById(sectionId);
  if (!section) throw new PlatformError(404, "Cover photo was not found.");
  const covers = await readCoverMap();
  const cover = covers[section.id];
  if (!cover) throw new PlatformError(404, "Cover photo was not found.");
  if (r2IsDisabled()) {
    return { body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), contentType: "image/jpeg" };
  }
  try {
    const object = await r2Client.send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: cover.key }));
    if (!object.Body) throw new PlatformError(503, "The cover photo could not be opened.");
    return {
      body: Buffer.from(await object.Body.transformToByteArray()),
      contentType: cover.contentType || object.ContentType || "image/jpeg",
    };
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    if (isMissingStorageObject(error)) throw new PlatformError(404, "Cover photo was not found.");
    throw new PlatformError(503, "The cover photo could not be opened.");
  }
}
