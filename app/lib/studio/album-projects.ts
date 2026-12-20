import "server-only";

import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { adminDb } from "../firebase-admin";
import { listEvents, PlatformError, type StudioEvent } from "../platform";
import { getR2BucketName, noteDisabledObject, r2Client, r2IsDisabled } from "../r2";
import { isMissingStorageObject } from "../r2-delete";
import { ALBUM_PRODUCTION_STATUS_LABELS } from "../panel-constants";
import { ALBUM_PAGE_STATUSES, ALBUM_PRODUCTION_STATUSES, ALBUM_REVIEW_STATUSES } from "./constants";
import { logActivity } from "./activity";
import { notifyClientPortal } from "./client-portal-notifications";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE = 80 * 1024 * 1024;

export type AlbumReviewStatus = (typeof ALBUM_REVIEW_STATUSES)[number];
export type AlbumProductionStatus = (typeof ALBUM_PRODUCTION_STATUSES)[number];
export type AlbumPageStatus = (typeof ALBUM_PAGE_STATUSES)[number];

export type PageFeedback = {
  comment: string;
  status: AlbumPageStatus;
  revision: number;
  at: number;
  actorRole: "client" | "staff";
};

export type AlbumPage = {
  id: string;
  albumId: string;
  sortIndex: number;
  pageNumber: number;
  imageKey: string;
  imageFilename: string;
  contentType: string;
  revision: number;
  pageStatus: AlbumPageStatus;
  clientComment: string;
  updatedSinceReview: boolean;
  approvedAt: number | null;
  changesRequestedAt: number | null;
  feedbackHistory: PageFeedback[];
  createdAt: number;
  updatedAt: number;
};

export type AlbumProject = {
  id: string;
  clientId: string;
  clientName: string;
  eventId: string;
  eventName: string;
  title: string;
  internalDescription: string;
  reviewStatus: AlbumReviewStatus;
  productionStatus: AlbumProductionStatus;
  reviewVersion: number;
  sentForReviewAt: number | null;
  finalApprovedAt: number | null;
  finalApprovedVersion: number | null;
  reopenedAt: number | null;
  reopenReason: string;
  visibleToClient: boolean;
  pageCount: number;
  approvalProgress: { total: number; approved: number; changes: number; awaiting: number };
  productionHistory: { status: AlbumProductionStatus; at: number; actorUid?: string }[];
  createdAt: number;
  updatedAt: number;
};

type AlbumDoc = FirebaseFirestore.DocumentData;

function reviewStatus(value: unknown): AlbumReviewStatus {
  return ALBUM_REVIEW_STATUSES.includes(value as AlbumReviewStatus) ? (value as AlbumReviewStatus) : "draft";
}

function productionStatus(value: unknown): AlbumProductionStatus {
  return ALBUM_PRODUCTION_STATUSES.includes(value as AlbumProductionStatus)
    ? (value as AlbumProductionStatus)
    : "not_started";
}

function pageStatus(value: unknown): AlbumPageStatus {
  return ALBUM_PAGE_STATUSES.includes(value as AlbumPageStatus) ? (value as AlbumPageStatus) : "awaiting_review";
}

function albumFrom(id: string, data: AlbumDoc): AlbumProject {
  const progress = data.approvalProgress ?? {};
  return {
    id,
    clientId: String(data.clientId ?? ""),
    clientName: String(data.clientName ?? ""),
    eventId: String(data.eventId ?? ""),
    eventName: String(data.eventName ?? ""),
    title: String(data.title ?? ""),
    internalDescription: String(data.internalDescription ?? ""),
    reviewStatus: reviewStatus(data.reviewStatus),
    productionStatus: productionStatus(data.productionStatus),
    reviewVersion: Number(data.reviewVersion ?? 1),
    sentForReviewAt: typeof data.sentForReviewAt === "number" ? data.sentForReviewAt : null,
    finalApprovedAt: typeof data.finalApprovedAt === "number" ? data.finalApprovedAt : null,
    finalApprovedVersion: typeof data.finalApprovedVersion === "number" ? data.finalApprovedVersion : null,
    reopenedAt: typeof data.reopenedAt === "number" ? data.reopenedAt : null,
    reopenReason: String(data.reopenReason ?? ""),
    visibleToClient: data.visibleToClient === true,
    pageCount: Number(data.pageCount ?? 0),
    approvalProgress: {
      total: Number(progress.total ?? 0),
      approved: Number(progress.approved ?? 0),
      changes: Number(progress.changes ?? 0),
      awaiting: Number(progress.awaiting ?? 0),
    },
    productionHistory: Array.isArray(data.productionHistory)
      ? data.productionHistory.map((row: { status?: unknown; at?: unknown; actorUid?: unknown }) => ({
          status: productionStatus(row.status),
          at: Number(row.at ?? 0),
          ...(typeof row.actorUid === "string" && row.actorUid ? { actorUid: row.actorUid } : {}),
        }))
      : [],
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

function pageFrom(id: string, albumId: string, data: AlbumDoc): AlbumPage {
  const history = Array.isArray(data.feedbackHistory) ? data.feedbackHistory : [];
  return {
    id,
    albumId,
    sortIndex: Number(data.sortIndex ?? 0),
    pageNumber: Number(data.pageNumber ?? 1),
    imageKey: String(data.imageKey ?? ""),
    imageFilename: String(data.imageFilename ?? ""),
    contentType: String(data.contentType ?? "image/jpeg"),
    revision: Number(data.revision ?? 1),
    pageStatus: pageStatus(data.pageStatus),
    clientComment: String(data.clientComment ?? ""),
    updatedSinceReview: data.updatedSinceReview === true,
    approvedAt: typeof data.approvedAt === "number" ? data.approvedAt : null,
    changesRequestedAt: typeof data.changesRequestedAt === "number" ? data.changesRequestedAt : null,
    feedbackHistory: history.map((row: PageFeedback) => ({
      comment: String(row.comment ?? ""),
      status: pageStatus(row.status),
      revision: Number(row.revision ?? 1),
      at: Number(row.at ?? 0),
      actorRole: row.actorRole === "staff" ? "staff" : "client",
    })),
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

function albumRef(albumId: string) {
  if (!ID_PATTERN.test(albumId)) throw new PlatformError(404, "Album was not found.");
  return adminDb.collection("albumProjects").doc(albumId);
}

async function loadEvent(eventId: string): Promise<StudioEvent> {
  const snap = await adminDb.collection("events").doc(eventId).get();
  if (!snap.exists) throw new PlatformError(404, "Event was not found.");
  const events = await listEvents();
  const found = events.find((event) => event.id === eventId);
  if (!found) throw new PlatformError(404, "Event was not found.");
  return found;
}

async function requireAlbum(albumId: string) {
  const snap = await albumRef(albumId).get();
  if (!snap.exists) throw new PlatformError(404, "Album was not found.");
  return albumFrom(albumId, snap.data() ?? {});
}

export async function albumPageImageUrl(key: string) {
  if (!key) throw new PlatformError(400, "Image is missing.");
  if (r2IsDisabled()) {
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    } catch (error) {
      if (isMissingStorageObject(error)) throw new PlatformError(404, "The album image could not be opened.");
      throw new PlatformError(503, "The album image could not be opened.");
    }
    return `http://127.0.0.1:0/${key}`;
  }
  return getSignedUrl(
    r2Client,
    new GetObjectCommand({ Bucket: getR2BucketName(), Key: key, ResponseContentDisposition: "inline" }),
    { expiresIn: 600 },
  );
}

async function syncProgress(albumId: string) {
  const pages = await listAlbumPages(albumId);
  const total = pages.length;
  const approved = pages.filter((page) => page.pageStatus === "approved").length;
  const changes = pages.filter((page) => page.pageStatus === "changes_requested").length;
  const awaiting = total - approved - changes;
  await albumRef(albumId).update({
    pageCount: total,
    approvalProgress: { total, approved, changes, awaiting },
    updatedAt: Date.now(),
  });
}

async function renumberPages(albumId: string) {
  const pages = await listAlbumPages(albumId);
  const sorted = [...pages].sort((a, b) => a.sortIndex - b.sortIndex || a.createdAt - b.createdAt);
  const batch = adminDb.batch();
  sorted.forEach((page, index) => {
    batch.update(albumRef(albumId).collection("pages").doc(page.id), {
      sortIndex: index,
      pageNumber: index + 1,
      updatedAt: Date.now(),
    });
  });
  await batch.commit();
  await syncProgress(albumId);
}

export async function listAlbumPages(albumId: string) {
  const snapshot = await albumRef(albumId).collection("pages").get();
  return snapshot.docs
    .map((doc) => pageFrom(doc.id, albumId, doc.data()))
    .sort((a, b) => a.sortIndex - b.sortIndex || a.pageNumber - b.pageNumber);
}

export async function listAlbumProjects(filters?: {
  clientId?: string;
  eventId?: string;
  reviewStatus?: AlbumReviewStatus;
  productionStatus?: AlbumProductionStatus;
  q?: string;
}) {
  const snapshot = await adminDb.collection("albumProjects").get();
  let rows = snapshot.docs.map((doc) => albumFrom(doc.id, doc.data()));
  if (filters?.clientId) rows = rows.filter((row) => row.clientId === filters.clientId);
  if (filters?.eventId) rows = rows.filter((row) => row.eventId === filters.eventId);
  if (filters?.reviewStatus) rows = rows.filter((row) => row.reviewStatus === filters.reviewStatus);
  if (filters?.productionStatus) rows = rows.filter((row) => row.productionStatus === filters.productionStatus);
  if (filters?.q) {
    const q = filters.q.toLowerCase();
    rows = rows.filter(
      (row) =>
        row.title.toLowerCase().includes(q) ||
        row.clientName.toLowerCase().includes(q) ||
        row.eventName.toLowerCase().includes(q),
    );
  }
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function albumDashboardSummary() {
  const albums = await listAlbumProjects();
  return {
    total: albums.length,
    awaitingClientReview: albums.filter((a) => a.reviewStatus === "awaiting_client_review").length,
    revisionRequested: albums.filter((a) => a.reviewStatus === "revision_requested").length,
    awaitingFinalApproval: albums.filter((a) => a.reviewStatus === "awaiting_final_approval").length,
    approved: albums.filter((a) => a.reviewStatus === "finally_approved").length,
    inProduction: albums.filter((a) =>
      ["sent_for_printing", "printing"].includes(a.productionStatus),
    ).length,
    delivered: albums.filter((a) => a.productionStatus === "delivered").length,
  };
}

export async function createAlbumProject(body: Record<string, unknown>) {
  const clientId = String(body.clientId ?? "").trim();
  const eventId = String(body.eventId ?? "").trim();
  const title = String(body.title ?? "").trim().slice(0, 180);
  const internalDescription = String(body.internalDescription ?? "").trim().slice(0, 4000);
  if (!clientId || !eventId || !title) throw new PlatformError(400, "Client, event, and album title are required.");
  const event = await loadEvent(eventId);
  if (event.clientId !== clientId) throw new PlatformError(400, "Event does not belong to this client.");
  const clientSnap = await adminDb.collection("clients").doc(clientId).get();
  if (!clientSnap.exists) throw new PlatformError(404, "Client was not found.");
  const now = Date.now();
  const id = crypto.randomUUID();
  const record = {
    clientId,
    clientName: String(clientSnap.data()?.name ?? event.clientName),
    eventId,
    eventName: event.name,
    title,
    internalDescription,
    reviewStatus: "draft",
    productionStatus: "not_started",
    reviewVersion: 1,
    sentForReviewAt: null,
    finalApprovedAt: null,
    finalApprovedVersion: null,
    reopenedAt: null,
    reopenReason: "",
    visibleToClient: false,
    pageCount: 0,
    approvalProgress: { total: 0, approved: 0, changes: 0, awaiting: 0 },
    productionHistory: [],
    createdAt: now,
    updatedAt: now,
  };
  await albumRef(id).set(record);
  await logActivity({ type: "album_created", clientId, eventId, actorUid: "studio", actorRole: "staff", metadata: { albumId: id, title } });
  return albumFrom(id, record);
}

export async function updateAlbumProject(albumId: string, body: Record<string, unknown>) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus === "finally_approved" && album.productionStatus !== "not_started") {
    throw new PlatformError(400, "Approved albums in production cannot be edited here.");
  }
  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 180);
  if (typeof body.internalDescription === "string") patch.internalDescription = body.internalDescription.trim().slice(0, 4000);
  await albumRef(albumId).update(patch);
  return requireAlbum(albumId);
}

export async function presignAlbumPageUpload(
  albumId: string,
  filename: string,
  contentType: string,
  size: number,
  replacePageId?: string,
) {
  await requireAlbum(albumId);
  if (!IMAGE_TYPES.has(contentType)) throw new PlatformError(400, "Use JPEG, PNG, or WebP album page images.");
  if (size < 1 || size > MAX_IMAGE) throw new PlatformError(400, "File too large.");
  const ext = filename.split(".").pop()?.toLowerCase() || "jpg";
  const pageId = replacePageId && ID_PATTERN.test(replacePageId) ? replacePageId : crypto.randomUUID();
  let revision = 1;
  if (replacePageId) {
    const existing = await albumRef(albumId).collection("pages").doc(replacePageId).get();
    if (!existing.exists) throw new PlatformError(404, "Page not found.");
    revision = Number(existing.data()?.revision ?? 1) + 1;
  } else {
    const pages = await listAlbumPages(albumId);
    revision = 1;
    if (pages.length >= 200) throw new PlatformError(400, "Album cannot exceed 200 pages.");
  }
  const key = `album-projects/${albumId}/pages/${pageId}-v${revision}.${ext}`;
  if (r2IsDisabled()) {
    noteDisabledObject(key, { size, contentType, mode: "ok" });
    return { uploadUrl: `http://127.0.0.1:0/${key}`, key, pageId, revision, contentType };
  }
  const url = await getSignedUrl(
    r2Client,
    new PutObjectCommand({ Bucket: getR2BucketName(), Key: key, ContentType: contentType, ContentLength: size }),
    { expiresIn: 600 },
  );
  return { uploadUrl: url, key, pageId, revision, contentType };
}

export async function completeAlbumPageUpload(
  albumId: string,
  body: {
    pageId: string;
    key: string;
    filename: string;
    contentType: string;
    revision: number;
    replacePageId?: string;
  },
) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus === "finally_approved") throw new PlatformError(400, "Album is finally approved.");
  if (!body.key.startsWith(`album-projects/${albumId}/`)) {
    throw new PlatformError(400, "The file has not been uploaded yet.");
  }
  try {
    await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: body.key }));
  } catch (error) {
    if (isMissingStorageObject(error)) throw new PlatformError(400, "The file has not been uploaded yet.");
    throw new PlatformError(503, "The album image could not be verified.");
  }
  const now = Date.now();
  const pagesRef = albumRef(albumId).collection("pages");
  const replaceId = body.replacePageId && ID_PATTERN.test(body.replacePageId) ? body.replacePageId : null;

  if (replaceId) {
    const ref = pagesRef.doc(replaceId);
    const snap = await ref.get();
    if (!snap.exists) throw new PlatformError(404, "Page not found.");
    const prev = pageFrom(replaceId, albumId, snap.data() ?? {});
    const oldKey = prev.imageKey;
    const history = [...prev.feedbackHistory];
    if (prev.clientComment) {
      history.push({
        comment: prev.clientComment,
        status: prev.pageStatus,
        revision: prev.revision,
        at: now,
        actorRole: "client",
      });
    }
    await ref.update({
      imageKey: body.key,
      imageFilename: body.filename.slice(0, 240),
      contentType: body.contentType,
      revision: body.revision,
      pageStatus: "awaiting_review",
      clientComment: "",
      updatedSinceReview: true,
      approvedAt: null,
      changesRequestedAt: null,
      feedbackHistory: history,
      updatedAt: now,
    });
    if (oldKey && oldKey !== body.key) {
      await r2Client.send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: oldKey })).catch(() => undefined);
    }
  } else {
    const pages = await listAlbumPages(albumId);
    const sortIndex = pages.length;
    await pagesRef.doc(body.pageId).set({
      sortIndex,
      pageNumber: sortIndex + 1,
      imageKey: body.key,
      imageFilename: body.filename.slice(0, 240),
      contentType: body.contentType,
      revision: body.revision,
      pageStatus: "awaiting_review",
      clientComment: "",
      updatedSinceReview: false,
      approvedAt: null,
      changesRequestedAt: null,
      feedbackHistory: [],
      createdAt: now,
      updatedAt: now,
    });
    await renumberPages(albumId);
    return { pages: await listAlbumPages(albumId) };
  }

  await syncProgress(albumId);
  await deriveReviewStatus(albumId);
  const refreshed = await requireAlbum(albumId);
  if (replaceId && refreshed.visibleToClient) {
    await notifyClientPortal({
      clientId: refreshed.clientId,
      albumId,
      type: "page_revised",
      title: "Album page updated",
      message: `Page ${(await listAlbumPages(albumId)).find((p) => p.id === replaceId)?.pageNumber ?? ""} has been revised.`,
      href: `/client/albums/${albumId}`,
      dedupeKey: `page:${replaceId}:v${body.revision}`,
    });
  }
  return { pages: await listAlbumPages(albumId) };
}

export async function deleteAlbumPage(albumId: string, pageId: string) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus === "finally_approved") throw new PlatformError(400, "Cannot delete pages from a finally approved album.");
  const ref = albumRef(albumId).collection("pages").doc(pageId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Page not found.");
  const key = String(snap.data()?.imageKey ?? "");
  await ref.delete();
  if (key) await r2Client.send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: key })).catch(() => undefined);
  await renumberPages(albumId);
  return listAlbumPages(albumId);
}

export async function reorderAlbumPages(albumId: string, pageIds: string[]) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus === "finally_approved") throw new PlatformError(400, "Cannot reorder a finally approved album.");
  const pages = await listAlbumPages(albumId);
  const known = new Set(pages.map((page) => page.id));
  if (pageIds.length !== pages.length || pageIds.some((id) => !known.has(id))) {
    throw new PlatformError(400, "Invalid page order.");
  }
  const batch = adminDb.batch();
  pageIds.forEach((id, index) => {
    batch.update(albumRef(albumId).collection("pages").doc(id), { sortIndex: index, pageNumber: index + 1, updatedAt: Date.now() });
  });
  await batch.commit();
  await syncProgress(albumId);
  return listAlbumPages(albumId);
}

async function deriveReviewStatus(albumId: string) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus === "draft" || album.reviewStatus === "finally_approved") return album;
  const pages = await listAlbumPages(albumId);
  if (!pages.length) return album;
  let next: AlbumReviewStatus = album.reviewStatus;
  if (pages.some((p) => p.pageStatus === "changes_requested")) next = "revision_requested";
  else if (pages.every((p) => p.pageStatus === "approved")) next = "awaiting_final_approval";
  else if (album.visibleToClient) next = "awaiting_client_review";
  if (next !== album.reviewStatus) {
    await albumRef(albumId).update({ reviewStatus: next, updatedAt: Date.now() });
  }
  return requireAlbum(albumId);
}

export async function sendAlbumForClientReview(albumId: string) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus === "finally_approved" || album.finalApprovedAt !== null) {
    throw new PlatformError(400, "This album is finally approved. An owner must reopen it before it can be sent for review.");
  }
  const pages = await listAlbumPages(albumId);
  if (!pages.length) throw new PlatformError(400, "Upload at least one page before sending for review.");
  const now = Date.now();
  const nextVersion = album.reviewVersion + 1;
  await albumRef(albumId).update({
    visibleToClient: true,
    reviewStatus: "awaiting_client_review",
    sentForReviewAt: now,
    reviewVersion: nextVersion,
    updatedAt: now,
  });
  const batch = adminDb.batch();
  for (const page of pages) {
    if (page.pageStatus === "approved" && !page.updatedSinceReview) continue;
    batch.update(albumRef(albumId).collection("pages").doc(page.id), {
      updatedSinceReview: false,
      pageStatus: page.updatedSinceReview || page.pageStatus !== "approved" ? "awaiting_review" : page.pageStatus,
      updatedAt: now,
    });
  }
  await batch.commit();
  await syncProgress(albumId);
  await notifyClientPortal({
    clientId: album.clientId,
    albumId,
    type: album.sentForReviewAt ? "album_resubmitted" : "album_sent_for_review",
    title: album.sentForReviewAt ? "Album resubmitted for review" : "Album ready for your review",
    message: `${album.title} is ready to review.`,
    href: `/client/albums/${albumId}`,
    dedupeKey: `review:${albumId}:v${nextVersion}`,
  });
  await logActivity({
    type: "album_sent_for_review",
    clientId: album.clientId,
    eventId: album.eventId,
    actorUid: "studio",
    actorRole: "staff",
    metadata: { albumId },
  });
  return requireAlbum(albumId);
}

export async function reopenAlbumApproval(albumId: string, reason: string, actorUid: string) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus !== "finally_approved") {
    throw new PlatformError(400, "Only a finally approved album can be reopened.");
  }
  const text = reason.trim();
  if (!text) throw new PlatformError(400, "A reason is required to reopen approval.");
  const now = Date.now();
  const pages = await listAlbumPages(albumId);
  await albumRef(albumId).update({
    reviewStatus: "awaiting_client_review",
    productionStatus: "not_started",
    visibleToClient: true,
    reopenedAt: now,
    reopenReason: text.slice(0, 2000),
    finalApprovedAt: null,
    finalApprovedVersion: null,
    updatedAt: now,
  });
  if (pages.length) {
    const batch = adminDb.batch();
    for (const page of pages) {
      batch.update(albumRef(albumId).collection("pages").doc(page.id), {
        pageStatus: "awaiting_review",
        approvedAt: null,
        changesRequestedAt: null,
        clientComment: "",
        updatedSinceReview: false,
        updatedAt: now,
      });
    }
    await batch.commit();
  }
  await syncProgress(albumId);
  await notifyClientPortal({
    clientId: album.clientId,
    albumId,
    type: "album_resubmitted",
    title: "Album reopened for review",
    message: text.slice(0, 500),
    href: `/client/albums/${albumId}`,
    dedupeKey: `reopen:${albumId}:${now}`,
  });
  await logActivity({
    type: "album_reopened",
    clientId: album.clientId,
    eventId: album.eventId,
    actorUid,
    actorRole: "staff",
    metadata: { albumId, reviewVersion: album.reviewVersion },
  });
  return requireAlbum(albumId);
}

async function verifyAlbumPagesForDelivery(albumId: string) {
  const pages = await listAlbumPages(albumId);
  if (!pages.length) {
    throw new PlatformError(400, "The album has no pages. The album was not marked delivered.");
  }
  for (const page of pages) {
    if (!page.imageKey) {
      throw new PlatformError(400, `Page ${page.pageNumber} is missing its photograph. The album was not marked delivered.`);
    }
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: page.imageKey }));
    } catch (error) {
      if (isMissingStorageObject(error)) {
        throw new PlatformError(400, `Page ${page.pageNumber} could not be found in storage. The album was not marked delivered.`);
      }
      throw new PlatformError(503, "The album images could not be verified. The album was not marked delivered.");
    }
  }
}

export async function updateProductionStatus(albumId: string, status: AlbumProductionStatus, actorUid: string) {
  const album = await requireAlbum(albumId);
  if (album.reviewStatus !== "finally_approved") {
    throw new PlatformError(400, "Final client approval is required before production updates.");
  }
  if (!ALBUM_PRODUCTION_STATUSES.includes(status)) throw new PlatformError(400, "Invalid production status.");
  if (status === album.productionStatus) {
    throw new PlatformError(400, "The album is already at this production stage.");
  }
  const currentIndex = ALBUM_PRODUCTION_STATUSES.indexOf(album.productionStatus);
  const nextStatus = ALBUM_PRODUCTION_STATUSES[currentIndex + 1];
  if (status !== nextStatus) {
    throw new PlatformError(400, "Production can only move to the next stage.");
  }
  if (status === "delivered") await verifyAlbumPagesForDelivery(albumId);
  const now = Date.now();
  const history = [...album.productionHistory, { status, at: now, actorUid }];
  await albumRef(albumId).update({ productionStatus: status, productionHistory: history, updatedAt: now });
  const type =
    status === "delivered"
      ? "album_delivered"
      : status === "ready"
        ? "album_ready"
        : "production_status";
  await notifyClientPortal({
    clientId: album.clientId,
    albumId,
    type,
    title: "Album production update",
    message: `${album.title}: ${ALBUM_PRODUCTION_STATUS_LABELS[status]}.`,
    href: `/client/albums/${albumId}`,
    dedupeKey: `production:${albumId}:${status}:${now}`,
  });
  return requireAlbum(albumId);
}

export async function requireClientAlbum(albumId: string, clientId: string) {
  const album = await requireAlbum(albumId);
  if (album.clientId !== clientId) throw new PlatformError(403, "Forbidden.");
  if (!album.visibleToClient) throw new PlatformError(403, "Album is not available yet.");
  return album;
}

export async function listClientAlbums(clientId: string) {
  const snapshot = await adminDb.collection("albumProjects").where("clientId", "==", clientId).get();
  return snapshot.docs
    .map((doc) => albumFrom(doc.id, doc.data()))
    .filter((row) => row.visibleToClient)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function clientPageAction(
  albumId: string,
  clientId: string,
  pageId: string,
  action: "approve" | "request_changes",
  comment: string,
) {
  const album = await requireClientAlbum(albumId, clientId);
  if (album.reviewStatus === "finally_approved") throw new PlatformError(400, "Album is finally approved.");
  const ref = albumRef(albumId).collection("pages").doc(pageId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Page not found.");
  const page = pageFrom(pageId, albumId, snap.data() ?? {});
  const now = Date.now();
  if (action === "request_changes") {
    const text = comment.trim();
    if (!text) throw new PlatformError(400, "Please describe the changes you need.");
    const history = [...page.feedbackHistory, { comment: text, status: "changes_requested", revision: page.revision, at: now, actorRole: "client" as const }];
    await ref.update({
      pageStatus: "changes_requested",
      clientComment: text.slice(0, 4000),
      changesRequestedAt: now,
      approvedAt: null,
      feedbackHistory: history,
      updatedAt: now,
    });
  } else {
    const history = [...page.feedbackHistory, { comment: "", status: "approved", revision: page.revision, at: now, actorRole: "client" as const }];
    await ref.update({
      pageStatus: "approved",
      clientComment: "",
      approvedAt: now,
      changesRequestedAt: null,
      feedbackHistory: history,
      updatedAt: now,
    });
  }
  await syncProgress(albumId);
  const updated = await deriveReviewStatus(albumId);
  await logActivity({
    type: action === "approve" ? "album_page_approved" : "album_page_revision",
    clientId,
    eventId: album.eventId,
    actorUid: clientId,
    actorRole: "client",
    metadata: { albumId, pageId, pageNumber: page.pageNumber },
  });
  return updated;
}

export async function clientFinalAlbumApproval(albumId: string, clientId: string) {
  const album = await requireClientAlbum(albumId, clientId);
  const pages = await listAlbumPages(albumId);
  if (!pages.length) throw new PlatformError(400, "Album has no pages.");
  if (pages.some((page) => page.pageStatus !== "approved")) {
    throw new PlatformError(400, "Approve every page before final album approval.");
  }
  const now = Date.now();
  await albumRef(albumId).update({
    reviewStatus: "finally_approved",
    productionStatus: "not_started",
    finalApprovedAt: now,
    finalApprovedVersion: album.reviewVersion,
    updatedAt: now,
  });
  await notifyClientPortal({
    clientId,
    albumId,
    type: "final_approval_recorded",
    title: "Album approved for production",
    message: `${album.title} has been finally approved.`,
    href: `/client/albums/${albumId}`,
    dedupeKey: `final:${albumId}:v${album.reviewVersion}`,
  });
  await logActivity({ type: "album_finally_approved", clientId, eventId: album.eventId, actorUid: clientId, actorRole: "client", metadata: { albumId } });
  return requireAlbum(albumId);
}

function viewerPage(page: AlbumPage) {
  return {
    id: page.id,
    albumId: page.albumId,
    sortIndex: page.sortIndex,
    pageNumber: page.pageNumber,
    imageFilename: page.imageFilename,
    contentType: page.contentType,
    revision: page.revision,
    pageStatus: page.pageStatus,
    clientComment: page.clientComment,
    updatedSinceReview: page.updatedSinceReview,
    approvedAt: page.approvedAt,
    changesRequestedAt: page.changesRequestedAt,
    feedbackHistory: page.feedbackHistory,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    hasImage: Boolean(page.imageKey),
  };
}

export async function getAlbumWithPages(albumId: string, options?: { signedUrls?: boolean; viewer?: boolean }) {
  const album = await requireAlbum(albumId);
  const pages = await listAlbumPages(albumId);
  if (options?.viewer) return { album, pages: pages.map(viewerPage) };
  if (!options?.signedUrls) return { album, pages };
  const withUrls = await Promise.all(
    pages.map(async (page) => ({
      ...page,
      imageUrl: page.imageKey ? await albumPageImageUrl(page.imageKey) : null,
    })),
  );
  return { album, pages: withUrls };
}

export async function purgeAlbumProjectsForClient(clientId: string, errors: string[]) {
  const snapshot = await adminDb.collection("albumProjects").where("clientId", "==", clientId).get();
  for (const doc of snapshot.docs) {
    const pages = await doc.ref.collection("pages").get();
    for (const page of pages.docs) {
      const key = String(page.data().imageKey ?? "");
      if (key) {
        await r2Client.send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: key })).catch(() => errors.push(`r2:${key}`));
      }
      await page.ref.delete().catch(() => errors.push(`firestore:albumProjects/${doc.id}/pages/${page.id}`));
    }
    await doc.ref.delete().catch(() => errors.push(`firestore:albumProjects/${doc.id}`));
  }
  const notes = await adminDb.collection("clientPortalNotifications").where("clientId", "==", clientId).get();
  await Promise.all(notes.docs.map((row) => row.ref.delete().catch(() => errors.push(`firestore:clientPortalNotifications/${row.id}`))));
}