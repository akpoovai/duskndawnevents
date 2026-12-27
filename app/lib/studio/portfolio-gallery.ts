import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { portfolioCategories } from "../../content/site";
import { adminDb } from "../firebase-admin";
import { PlatformError } from "../platform";
import { deleteStoredObject, isMissingStorageObject } from "../r2-delete";
import { getR2BucketName, noteDisabledObject, r2Client, r2IsDisabled } from "../r2";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE = 50 * 1024 * 1024;
const GALLERY_DOC = "portfolioGallery";
const KEY_PREFIX = "site-portfolio/";

export type PortfolioCustomPhoto = {
  id: string;
  key: string;
  alt: string;
  width: number;
  height: number;
  sort: number;
  createdAt: number;
};

type CategoryGalleryState = {
  hiddenSrcs: string[];
  items: PortfolioCustomPhoto[];
};

export type PortfolioPhotoView = {
  id: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  custom: boolean;
};

function galleryRef() {
  return adminDb.collection("siteContent").doc(GALLERY_DOC);
}

export function portfolioCategoryBySlug(slug: string) {
  return portfolioCategories.find((category) => category.slug === slug) ?? null;
}

export function staticPortfolioPhotoId(src: string) {
  return `static-${createHash("sha256").update(src).digest("hex").slice(0, 24)}`;
}

function emptyState(): CategoryGalleryState {
  return { hiddenSrcs: [], items: [] };
}

function parseCategoryState(raw: unknown): CategoryGalleryState {
  if (!raw || typeof raw !== "object") return emptyState();
  const record = raw as { hiddenSrcs?: unknown; items?: unknown };
  const hiddenSrcs = Array.isArray(record.hiddenSrcs)
    ? record.hiddenSrcs.map((value) => String(value)).filter((src) => src.startsWith("/images/"))
    : [];
  const items: PortfolioCustomPhoto[] = [];
  if (Array.isArray(record.items)) {
    for (const row of record.items) {
      if (!row || typeof row !== "object") continue;
      const item = row as Record<string, unknown>;
      const id = String(item.id ?? "");
      const key = String(item.key ?? "");
      if (!id || !key.startsWith(KEY_PREFIX)) continue;
      items.push({
        id,
        key,
        alt: String(item.alt ?? ""),
        width: Math.max(1, Number(item.width ?? 1)),
        height: Math.max(1, Number(item.height ?? 1)),
        sort: Number(item.sort ?? 0),
        createdAt: Number(item.createdAt ?? 0),
      });
    }
  }
  items.sort((a, b) => a.sort - b.sort || a.createdAt - b.createdAt);
  return { hiddenSrcs, items };
}

async function readCategoryState(slug: string) {
  const category = portfolioCategoryBySlug(slug);
  if (!category) throw new PlatformError(404, "That portfolio category was not found.");
  const snap = await galleryRef().get();
  const data = snap.data() ?? {};
  return parseCategoryState(data[slug]);
}

async function writeCategoryState(slug: string, state: CategoryGalleryState) {
  await galleryRef().set({ [slug]: state }, { merge: true });
}

export function publicPortfolioPhotoSrc(photoId: string) {
  return `/api/portfolio-photos/${encodeURIComponent(photoId)}`;
}

export async function resolveCategoryPhotos(slug: string): Promise<PortfolioPhotoView[]> {
  const category = portfolioCategoryBySlug(slug);
  if (!category) return [];
  const state = await readCategoryState(slug);
  const hidden = new Set(state.hiddenSrcs);
  const staticPhotos = category.photos
    .filter((photo) => !hidden.has(photo.src))
    .map((photo) => ({
      id: staticPortfolioPhotoId(photo.src),
      src: photo.src,
      alt: photo.alt,
      width: photo.width,
      height: photo.height,
      custom: false,
    }));
  const customPhotos = state.items.map((item) => ({
    id: item.id,
    src: publicPortfolioPhotoSrc(item.id),
    alt: item.alt,
    width: item.width,
    height: item.height,
    custom: true,
  }));
  return [...staticPhotos, ...customPhotos];
}

export async function listCategoryPhotosForStaff(slug: string) {
  const category = portfolioCategoryBySlug(slug);
  if (!category) throw new PlatformError(404, "That portfolio category was not found.");
  const photos = await resolveCategoryPhotos(slug);
  return {
    slug: category.slug,
    label: category.label,
    title: category.title,
    photos,
  };
}

export function listPortfolioCategoriesForStaff() {
  return portfolioCategories.map((category) => ({
    slug: category.slug,
    label: category.label,
    title: category.title,
    photoCount: category.photos.length,
  }));
}

function assertUploadKey(slug: string, key: string) {
  if (!key.startsWith(`${KEY_PREFIX}${slug}/upload-`)) {
    throw new PlatformError(400, "The photograph has not been uploaded yet.");
  }
}

export async function presignPortfolioUpload(slug: string, contentType: string, size: number) {
  const category = portfolioCategoryBySlug(slug);
  if (!category) throw new PlatformError(404, "That portfolio category was not found.");
  if (!IMAGE_TYPES.has(contentType)) throw new PlatformError(400, "Use a JPEG, PNG, or WebP photograph.");
  if (!Number.isFinite(size) || size < 1 || size > MAX_IMAGE) {
    throw new PlatformError(400, "Use a photograph smaller than 50 MB.");
  }
  const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  const key = `${KEY_PREFIX}${slug}/upload-${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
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

export async function completePortfolioUpload(slug: string, key: string, altText?: string) {
  const category = portfolioCategoryBySlug(slug);
  if (!category) throw new PlatformError(404, "That portfolio category was not found.");
  assertUploadKey(slug, key);
  try {
    await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  } catch (error) {
    if (isMissingStorageObject(error)) throw new PlatformError(400, "The photograph has not been uploaded yet.");
    throw new PlatformError(503, "The photograph could not be verified.");
  }

  const photoId = `custom-${randomUUID().replace(/-/g, "")}`;
  let storedKey = `${KEY_PREFIX}${slug}/${photoId}.jpg`;
  let width = 1600;
  let height = 2000;
  let contentType = "image/jpeg";

  if (!r2IsDisabled()) {
    const object = await r2Client.send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    if (!object.Body) throw new PlatformError(503, "The photograph could not be opened.");
    const original = Buffer.from(await object.Body.transformToByteArray());
    const image = sharp(original, { failOn: "none" }).rotate();
    const metadata = await image.metadata();
    const processed = await image
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    const processedMeta = await sharp(processed).metadata();
    width = Math.max(1, processedMeta.width ?? metadata.width ?? width);
    height = Math.max(1, processedMeta.height ?? metadata.height ?? height);
    await r2Client.send(
      new PutObjectCommand({
        Bucket: getR2BucketName(),
        Key: storedKey,
        Body: processed,
        ContentType: contentType,
      }),
    );
    try {
      await deleteStoredObject(key);
    } catch {
      // Staging object cleanup is best-effort.
    }
  } else {
    storedKey = key;
    noteDisabledObject(storedKey, { size: 1200, contentType, mode: "ok" });
  }

  const state = await readCategoryState(slug);
  const nextSort = state.items.reduce((max, item) => Math.max(max, item.sort), 0) + 1;
  const alt = (altText ?? "").trim() || `${category.label} photograph`;
  const record: PortfolioCustomPhoto = {
    id: photoId,
    key: storedKey,
    alt,
    width,
    height,
    sort: nextSort,
    createdAt: Date.now(),
  };
  state.items.push(record);
  await writeCategoryState(slug, state);
  return {
    photo: {
      id: record.id,
      src: publicPortfolioPhotoSrc(record.id),
      alt: record.alt,
      width: record.width,
      height: record.height,
      custom: true,
    },
  };
}

export async function deletePortfolioPhoto(slug: string, photoId: string) {
  const category = portfolioCategoryBySlug(slug);
  if (!category) throw new PlatformError(404, "That portfolio category was not found.");
  const state = await readCategoryState(slug);

  const staticPhoto = category.photos.find((photo) => staticPortfolioPhotoId(photo.src) === photoId);
  if (staticPhoto) {
    if (!state.hiddenSrcs.includes(staticPhoto.src)) {
      state.hiddenSrcs.push(staticPhoto.src);
      await writeCategoryState(slug, state);
    }
    return { removed: true, id: photoId };
  }

  const index = state.items.findIndex((item) => item.id === photoId);
  if (index < 0) throw new PlatformError(404, "That portfolio photograph was not found.");
  const [item] = state.items.splice(index, 1);
  if (!item.key.startsWith(KEY_PREFIX)) {
    throw new PlatformError(400, "That photograph cannot be removed from here.");
  }
  await writeCategoryState(slug, state);
  if (!r2IsDisabled()) {
    try {
      await deleteStoredObject(item.key);
    } catch {
      // Metadata is already removed; storage cleanup can be retried manually.
    }
  }
  return { removed: true, id: photoId };
}

export async function readPublicPortfolioPhoto(photoId: string) {
  if (!photoId.startsWith("custom-")) throw new PlatformError(404, "Photograph was not found.");
  const snap = await galleryRef().get();
  const data = snap.data() ?? {};
  for (const slug of portfolioCategories.map((category) => category.slug)) {
    const state = parseCategoryState(data[slug]);
    const item = state.items.find((row) => row.id === photoId);
    if (!item) continue;
    if (r2IsDisabled()) {
      return { body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), contentType: "image/jpeg" };
    }
    const object = await r2Client.send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: item.key }));
    if (!object.Body) throw new PlatformError(503, "The photograph could not be opened.");
    return {
      body: Buffer.from(await object.Body.transformToByteArray()),
      contentType: object.ContentType || "image/jpeg",
    };
  }
  throw new PlatformError(404, "Photograph was not found.");
}