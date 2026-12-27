import "server-only";

import { adminDb } from "../firebase-admin";
import { ForbiddenError } from "../auth-server";
import { clientDownloadPermitted, eventFrom, listEvents, ownedEvent, PlatformError, requireStaff, type StudioEvent } from "../platform";
import { markSelectionCompletionNotificationRead } from "./admin-notifications";
import { notifyClientPortal } from "./client-portal-notifications";
import { logActivity } from "./activity";
import { listSubGalleries, createSubGallery, updateSubGallery, deleteSubGallery } from "./sub-galleries";

export type DownloadPermissionStatus = "none" | "pending" | "approved" | "rejected";

async function selectedIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("selections").get();
  return new Set(snapshot.docs.map((doc) => doc.id));
}

async function favouriteIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("favourites").get();
  return new Set(snapshot.docs.map((doc) => doc.id));
}

export async function requireClientEvent(clientId: string, eventId: string) {
  const snap = await adminDb.collection("events").doc(eventId).get();
  if (!snap.exists) throw new PlatformError(404, "Event was not found.");
  if (String(snap.data()?.clientId ?? "") !== clientId) throw new PlatformError(404, "Event was not found.");
  return eventFrom(eventId, snap.data() ?? {});
}

export async function listManageClientsEnhanced(request: Request) {
  await requireStaff(request);
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status");
  const view = url.searchParams.get("view") === "archived" ? "archived" : "active";
  const clients = await adminDb.collection("clients").get();
  const events = await listEvents();
  const rows = await Promise.all(
    clients.docs.map(async (doc) => {
      const id = doc.id;
      const data = doc.data();
      const galleryStatus = data.galleryStatus === "album_issued" ? "album_issued" : "ongoing_selection";
      const clientEvents = events.filter(
        (event) =>
          event.clientId === id &&
          event.status !== "cancelled" &&
          (view === "archived" ? event.archived : !event.archived),
      );
      const selectionTotal = clientEvents.reduce((sum, event) => sum + event.selectionCount, 0);
      const unseenGalleryCompletions = clientEvents.filter(
        (event) => event.selectionsLocked && !event.selectionCompletionAckAt,
      ).length;
      const unseenCompletion = unseenGalleryCompletions > 0;
      const pendingDownload = clientEvents.some(
        (event) => (event as StudioEvent & { downloadPermissionStatus?: string }).downloadPermissionStatus === "pending",
      );
      const dates = clientEvents.map((e) => e.date).filter(Boolean).sort();
      return {
        id,
        name: String(data.name ?? ""),
        email: String(data.email ?? ""),
        eventCount: clientEvents.length,
        selectionTotal,
        galleryStatus,
        weddingDate: dates[0] ?? "",
        unseenCompletion,
        unseenGalleryCompletions,
        pendingDownload,
        selectionSubmitted: clientEvents.some((event) => event.selectionsLocked && Boolean(event.selectionCompletedAt)),
        manageArchived: view === "archived",
      };
    }),
  );
  const unseenTotal = rows.reduce((sum, row) => sum + row.unseenGalleryCompletions, 0);
  return {
    clients: rows
      .filter((row) => row.eventCount > 0)
      .filter((row) => !statusFilter || statusFilter === "all" || row.galleryStatus === statusFilter)
      .sort((a, b) => a.name.localeCompare(b.name)),
    unseenCompletions: unseenTotal,
    view,
  };
}

export async function getGalleryWorkspace(request: Request, clientId: string, eventId: string) {
  await requireStaff(request);
  const event = await requireClientEvent(clientId, eventId);
  const clientSnap = await adminDb.collection("clients").doc(clientId).get();
  const clientName = String(clientSnap.data()?.name ?? "").trim() || event.name || "Client";
  const [folders, selections, favourites] = await Promise.all([
    listSubGalleries(eventId),
    selectedIds(eventId),
    favouriteIds(eventId),
  ]);
  const assetsSnap = await adminDb.collection("events").doc(eventId).collection("assets").where("status", "==", "completed").get();
  const selectedMedia = assetsSnap.docs
    .filter((doc) => selections.has(doc.id))
    .map((doc) => ({
      assetId: doc.id,
      filename: String(doc.data().originalFilename ?? ""),
      contentType: String(doc.data().contentType ?? "image/jpeg"),
      subGalleryId: String(doc.data().subGalleryId ?? "main"),
      selected: true,
      favourite: favourites.has(doc.id),
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename));
  const favouriteMedia = assetsSnap.docs
    .filter((doc) => favourites.has(doc.id))
    .map((doc) => ({
      assetId: doc.id,
      filename: String(doc.data().originalFilename ?? ""),
      contentType: String(doc.data().contentType ?? "image/jpeg"),
      subGalleryId: String(doc.data().subGalleryId ?? "main"),
      favourite: true,
      selected: selections.has(doc.id),
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename));
  return {
    event,
    clientName,
    folders,
    stats: {
      photoCount: assetsSnap.size,
      favouriteCount: favourites.size,
      favouriteLimit: event.favouriteLimit,
      favouriteRemaining: Math.max(0, event.favouriteLimit - favourites.size),
      selectionCount: selections.size,
      selectionLimit: event.selectionLimit,
      selectionRemaining: Math.max(0, event.selectionLimit - selections.size),
      selectionsLocked: event.selectionsLocked,
      selectionCompletedAt: event.selectionCompletedAt,
      downloadPermissionStatus: event.downloadPermissionStatus,
      downloadRequestAt: event.downloadRequestAt,
      downloadResolvedAt: event.downloadResolvedAt,
      downloadResolvedBy: event.downloadResolvedBy,
      downloadsEnabled: event.downloadsEnabled,
      selectionCompletionAckAt: event.selectionCompletionAckAt,
      galleryReopenedAt: event.galleryReopenedAt,
      galleryReopenReason: event.galleryReopenReason,
      galleryReopenedBy: event.galleryReopenedBy,
      galleryReadyAt: event.galleryReadyAt,
      mediaCount: event.mediaCount,
      galleryExpiryDate: event.galleryExpiryDate,
    },
    selectedMedia,
    favouriteMedia,
  };
}

function parseGalleryLimit(value: unknown, label: string) {
  const raw = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
  if (!Number.isFinite(raw)) throw new PlatformError(400, `${label} must be a valid number.`);
  if (raw < 0) throw new PlatformError(400, `${label} cannot be negative.`);
  const limit = Math.floor(raw);
  if (limit < 1 || limit > 5000) throw new PlatformError(400, `${label} must be between 1 and 5000.`);
  return limit;
}

/** Staff-only: update favourite and album selection limits for an existing gallery. */
export async function patchGallerySettings(request: Request, clientId: string, eventId: string, body: unknown) {
  await ownedEvent(request, eventId);
  await requireClientEvent(clientId, eventId);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Settings are required.");
  const record = body as Record<string, unknown>;
  const [selections, favourites] = await Promise.all([selectedIds(eventId), favouriteIds(eventId)]);

  const hasFavourite = record.favouriteLimit !== undefined && record.favouriteLimit !== null;
  const hasSelection = record.selectionLimit !== undefined && record.selectionLimit !== null;
  const hasExpiry = record.galleryExpiryDate !== undefined;
  if (!hasFavourite && !hasSelection && !hasExpiry) {
    throw new PlatformError(400, "Provide a limit or gallery expiry date to save.");
  }

  const eventSnap = await adminDb.collection("events").doc(eventId).get();
  const event = eventFrom(eventId, eventSnap.data() ?? {});

  const patch: Record<string, unknown> = { updatedAt: Date.now() };

  if (hasSelection) {
    const limit = parseGalleryLimit(record.selectionLimit, "Album selection limit");
    if (limit < selections.size) {
      throw new PlatformError(
        400,
        `Album selection limit cannot be less than photos already selected (${selections.size}).`,
      );
    }
    patch.selectionLimit = limit;
  }
  if (hasFavourite) {
    const limit = parseGalleryLimit(record.favouriteLimit, "Favourite limit");
    if (limit < favourites.size) {
      throw new PlatformError(
        400,
        `Favourite limit cannot be less than photos already favourited (${favourites.size}).`,
      );
    }
    patch.favouriteLimit = limit;
    patch.favouriteCount = favourites.size;
  }

  let nextExpiry = event.galleryExpiryDate;
  if (hasExpiry) {
    if (record.galleryExpiryDate === null || record.galleryExpiryDate === "") {
      nextExpiry = "";
      patch.galleryExpiryDate = "";
    } else if (typeof record.galleryExpiryDate === "string") {
      const trimmed = record.galleryExpiryDate.trim();
      if (trimmed && !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        throw new PlatformError(400, "Gallery expiry must be a valid calendar date.");
      }
      nextExpiry = trimmed;
      patch.galleryExpiryDate = trimmed;
    } else {
      throw new PlatformError(400, "Gallery expiry must be a date string or empty.");
    }
  }

  await adminDb.collection("events").doc(eventId).update(patch);
  if (hasExpiry && event.galleryExpiryDate !== nextExpiry) {
    const { scheduleGalleryNotification, notifyGalleryExpiryUpdated } = await import("./gallery-event-notifications");
    scheduleGalleryNotification(async () => {
      await notifyGalleryExpiryUpdated({
        clientId,
        eventId,
        previousExpiry: event.galleryExpiryDate,
        nextExpiry,
      });
    });
  }
  return getGalleryWorkspace(request, clientId, eventId);
}

export async function clientRequestDownload(request: Request, eventId: string, clientId: string) {
  const event = await requireClientEvent(clientId, eventId);
  if (event.selectionsLocked) throw new ForbiddenError("Gallery is locked.");
  const status = event.downloadPermissionStatus;
  if (status === "pending") throw new PlatformError(409, "A download request is already pending.");
  if (clientDownloadPermitted(event)) {
    throw new PlatformError(409, "Downloads are already approved for this gallery.");
  }
  const now = Date.now();
  await adminDb.collection("events").doc(eventId).update({
    downloadPermissionStatus: "pending",
    downloadRequestAt: now,
    downloadResolvedAt: null,
    downloadResolvedBy: null,
    downloadsEnabled: false,
    updatedAt: now,
  });
  const clientSnap = await adminDb.collection("clients").doc(clientId).get();
  const clientName = String(clientSnap.data()?.name ?? "Client");
  await adminDb.collection("adminNotifications").add({
    type: "reminder",
    reminderId: eventId,
    title: "Download permission requested",
    message: `${clientName} requested download access for “${event.name}”.`,
    date: "",
    notifyAt: now,
    read: false,
    readAt: null,
    createdAt: now,
    href: `/admin/manage-clients/${clientId}/events/${eventId}`,
  });
  await logActivity({
    type: "download_request_submitted",
    clientId,
    eventId,
    actorUid: clientId,
    actorRole: "client",
  });
  const { scheduleGalleryNotification, notifyDownloadRequestedEmailWhatsApp } = await import("./gallery-event-notifications");
  scheduleGalleryNotification(() =>
    notifyDownloadRequestedEmailWhatsApp({ clientId, eventId, requestedAt: now }),
  );
  return { downloadPermissionStatus: "pending" as const, downloadRequestAt: now };
}

export async function staffResolveDownload(
  request: Request,
  clientId: string,
  eventId: string,
  decision: "approve" | "reject",
) {
  const staff = await requireStaff(request);
  await ownedEvent(request, eventId);
  const event = await requireClientEvent(clientId, eventId);
  if (event.downloadPermissionStatus !== "pending") {
    throw new PlatformError(409, "There is no pending download request for this gallery.");
  }
  const now = Date.now();
  const approved = decision === "approve";
  await adminDb.collection("events").doc(eventId).update({
    downloadPermissionStatus: approved ? "approved" : "rejected",
    downloadsEnabled: approved,
    downloadResolvedAt: now,
    downloadResolvedBy: staff.uid,
    updatedAt: now,
  });
  await notifyClientPortal({
    clientId,
    albumId: eventId,
    type: "production_status",
    title: approved ? "Download permission approved" : "Download permission declined",
    message: approved
      ? `You may download photos from “${event.name}”. Open your gallery to use the download options.`
      : `Your download request for “${event.name}” was not approved. Contact the studio if you have questions.`,
    href: `/client/events/${eventId}`,
    dedupeKey: `download:${eventId}:${decision}:${now}`,
  });
  await logActivity({
    type: approved ? "download_request_approved" : "download_request_rejected",
    clientId,
    eventId,
    actorUid: staff.uid,
    actorRole: "staff",
  });
  return getGalleryWorkspace(request, clientId, eventId);
}

export async function acknowledgeSelectionCompletion(request: Request, clientId: string, eventId: string) {
  await requireStaff(request);
  await ownedEvent(request, eventId);
  const event = await requireClientEvent(clientId, eventId);
  if (!event.selectionsLocked || !event.selectionCompletedAt) {
    throw new PlatformError(400, "This gallery does not have a completed client selection to acknowledge.");
  }
  if (event.selectionCompletionAckAt) {
    return { acknowledgedAt: event.selectionCompletionAckAt, alreadyAcknowledged: true };
  }
  const now = Date.now();
  await adminDb.collection("events").doc(eventId).update({ selectionCompletionAckAt: now, updatedAt: now });
  await markSelectionCompletionNotificationRead(eventId, event.selectionCompletedAt);
  return { acknowledgedAt: now, alreadyAcknowledged: false };
}

export async function reopenGallerySelection(request: Request, clientId: string, eventId: string, reason: string) {
  const staff = await requireStaff(request);
  await ownedEvent(request, eventId);
  const trimmed = reason.trim();
  if (trimmed.length < 10) {
    throw new PlatformError(400, "Enter a reopening reason (at least 10 characters).");
  }
  const event = await requireClientEvent(clientId, eventId);
  if (!event.selectionsLocked) {
    throw new PlatformError(409, "This gallery is not locked.");
  }
  const now = Date.now();
  const submittedAt = event.selectionCompletedAt ?? event.lastSubmittedAt ?? now;
  await adminDb.collection("events").doc(eventId).update({
    selectionsLocked: false,
    selectionCompletionAckAt: null,
    galleryReopenedAt: now,
    galleryReopenReason: trimmed.slice(0, 2000),
    galleryReopenedBy: staff.uid,
    updatedAt: now,
  });
  await notifyClientPortal({
    clientId,
    albumId: eventId,
    type: "album_resubmitted",
    title: "Gallery reopened for selection",
    message: `You can view and update your gallery again. ${trimmed.slice(0, 450)}`,
    href: `/client/events/${eventId}`,
    dedupeKey: `gallery-reopen:${eventId}:${submittedAt}`,
  });
  await logActivity({
    type: "gallery_selection_reopened",
    clientId,
    eventId,
    actorUid: staff.uid,
    actorRole: "staff",
    metadata: { reason: trimmed.slice(0, 500), reopenedAt: now },
  });
  return {
    selectionsLocked: false,
    galleryReopenedAt: now,
    galleryReopenReason: trimmed.slice(0, 2000),
    galleryReopenedBy: staff.uid,
  };
}

export { createSubGallery, updateSubGallery, deleteSubGallery, listSubGalleries };