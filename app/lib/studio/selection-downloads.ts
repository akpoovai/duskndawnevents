import "server-only";

import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { adminDb } from "../firebase-admin";
import { ForbiddenError } from "../auth-server";
import { PlatformError } from "../platform";
import { getR2BucketName, r2Client } from "../r2";
import { isMissingStorageObject } from "../r2-delete";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const APPROVALS = "downloadApprovals";

export type DownloadApprovalStatus = "pending" | "approved" | "rejected";

function approvalRef(eventId: string, assetId: string) {
  return adminDb.collection("events").doc(eventId).collection(APPROVALS).doc(assetId);
}

function assetRef(eventId: string, assetId: string) {
  return adminDb.collection("events").doc(eventId).collection("assets").doc(assetId);
}

export async function listSelectionAssetIds(eventId: string) {
  const snap = await adminDb.collection("events").doc(eventId).collection("selections").get();
  return snap.docs.map((doc) => doc.id);
}

export async function beginSelectionDownloadRequest(eventId: string, clientId: string) {
  const assetIds = await listSelectionAssetIds(eventId);
  if (assetIds.length === 0) {
    throw new PlatformError(400, "Select photographs for your album before requesting download permission.");
  }
  const now = Date.now();
  const batch = adminDb.batch();
  const eventRef = adminDb.collection("events").doc(eventId);
  for (const assetId of assetIds) {
    if (!ID_PATTERN.test(assetId)) continue;
    batch.set(approvalRef(eventId, assetId), {
      status: "pending" satisfies DownloadApprovalStatus,
      clientId,
      requestedAt: now,
      resolvedAt: null,
    });
  }
  batch.update(eventRef, {
    downloadPermissionStatus: "pending",
    downloadRequestAt: now,
    downloadResolvedAt: null,
    downloadResolvedBy: null,
    downloadsEnabled: false,
    downloadRequestSelectionCount: assetIds.length,
    updatedAt: now,
  });
  await batch.commit();
  return { assetIds, count: assetIds.length, requestedAt: now };
}

export async function resolveSelectionDownloadApprovals(eventId: string, decision: "approve" | "reject") {
  const pending = await adminDb
    .collection("events")
    .doc(eventId)
    .collection(APPROVALS)
    .where("status", "==", "pending")
    .get();
  const now = Date.now();
  const status: DownloadApprovalStatus = decision === "approve" ? "approved" : "rejected";
  const batch = adminDb.batch();
  for (const doc of pending.docs) {
    batch.update(doc.ref, { status, resolvedAt: now });
  }
  await batch.commit();
  return pending.size;
}

export async function downloadApprovalMap(eventId: string) {
  const snap = await adminDb.collection("events").doc(eventId).collection(APPROVALS).get();
  const map = new Map<string, DownloadApprovalStatus>();
  for (const doc of snap.docs) {
    const status = doc.data().status;
    if (status === "pending" || status === "approved" || status === "rejected") {
      map.set(doc.id, status);
    }
  }
  return map;
}

export async function approvedDownloadAssetIds(eventId: string) {
  const snap = await adminDb
    .collection("events")
    .doc(eventId)
    .collection(APPROVALS)
    .where("status", "==", "approved")
    .get();
  return new Set(snap.docs.map((doc) => doc.id));
}

export async function assertClientDownloadAsset(eventId: string, assetId: string) {
  const doc = await approvalRef(eventId, assetId).get();
  if (doc.data()?.status !== "approved") {
    throw new ForbiddenError("This photograph is not approved for download.");
  }
}

export type SelectedDownloadFile = {
  assetId: string;
  storageKey: string;
  filename: string;
  contentType: string;
  size: number;
};

export type ExcludedSelectedDownload = {
  assetId: string;
  reason: "missing" | "incomplete" | "not_approved";
};

export async function prepareSelectedDownloadSet(eventId: string) {
  const approved = await approvedDownloadAssetIds(eventId);
  const files: SelectedDownloadFile[] = [];
  const excluded: ExcludedSelectedDownload[] = [];
  for (const assetId of approved) {
    const snap = await assetRef(eventId, assetId).get();
    const data = snap.data();
    const key = data?.key;
    const status = data?.status;
    const contentType = String(data?.contentType ?? "");
    if (!snap.exists || status !== "completed" || typeof key !== "string" || !contentType.startsWith("image/")) {
      excluded.push({ assetId, reason: snap.exists ? "incomplete" : "missing" });
      continue;
    }
    const size = Number(data?.size ?? 0);
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    } catch (error) {
      if (isMissingStorageObject(error)) {
        excluded.push({ assetId, reason: "missing" });
        continue;
      }
      throw new PlatformError(503, "The photo file could not be opened.");
    }
    files.push({
      assetId,
      storageKey: key,
      filename: String(data?.originalFilename ?? "download"),
      contentType,
      size,
    });
  }
  return { files, excluded };
}

export async function listPendingDownloadRequestsForStaff() {
  const snap = await adminDb.collection("events").where("downloadPermissionStatus", "==", "pending").get();
  const rows: {
    eventId: string;
    clientId: string;
    eventName: string;
    clientName: string;
    requestAt: number;
    selectionCount: number;
    assetIds: string[];
  }[] = [];
  for (const doc of snap.docs) {
    const data = doc.data();
    const eventId = doc.id;
    const clientId = String(data.clientId ?? "");
    const requestAt = Number(data.downloadRequestAt ?? 0);
    const approvals = await adminDb
      .collection("events")
      .doc(eventId)
      .collection(APPROVALS)
      .where("status", "==", "pending")
      .get();
    const assetIds = approvals.docs.map((item) => item.id);
    const clientSnap = clientId ? await adminDb.collection("clients").doc(clientId).get() : null;
    rows.push({
      eventId,
      clientId,
      eventName: String(data.name ?? "Gallery"),
      clientName: String(clientSnap?.data()?.name ?? "Client"),
      requestAt,
      selectionCount: assetIds.length || Number(data.downloadRequestSelectionCount ?? 0),
      assetIds,
    });
  }
  return rows.sort((a, b) => b.requestAt - a.requestAt);
}