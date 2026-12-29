import "server-only";

import { randomBytes } from "node:crypto";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { FieldValue } from "firebase-admin/firestore";
import {
  ForbiddenError,
  InvalidEventIdError,
  requireAuthenticatedUser,
  ServiceUnavailableError,
  UnauthorizedError,
} from "./auth-server";
import { publishRequestFirestoreReads } from "./firestore-read-diagnostics";
import { mapInfrastructureError } from "./infrastructure-errors";
import { adminAuth, adminDb } from "./firebase-admin";
import {
  cachedEvent,
  cachedListEvents,
  cachedSession,
  recordFirestoreRead,
  runWithFirestoreRequestScope,
  setCachedEvent,
  setCachedListEvents,
  setCachedSession,
} from "./request-firestore-scope";
import { getR2BucketName, r2Client, r2IsDisabled } from "./r2";
import { deleteStoredObject, isMissingStorageObject } from "./r2-delete";
import { EventCleanupError } from "./studio/event-deletion";
import { logActivity, listClientActivity } from "./studio/activity";
import { markSelectionCompletionNotificationRead, notifySelectionCompleted } from "./studio/admin-notifications";
import {
  CLIENT_RELATIONSHIP_STATUSES,
  type EventStatus,
  normalizeEventStatus,
  PAYMENT_STATUSES,
} from "./studio/constants";
import { ensureDefaultSubGallery, foldersForClientPortal, listSubGalleries } from "./studio/sub-galleries";
import { getOrCreateAlbum } from "./studio/albums";
import { listEventPayments } from "./studio/payments";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const ROLES = ["photographer", "videographer", "drone", "assistant", "other"] as const;
const STATUSES = ["enquiry", "quotation_sent", "follow_up", "booking_confirmed", "advance_paid", "upcoming", "event_completed", "photos_uploaded", "client_selection", "selection_completed", "album_design", "client_approval", "printing", "final_delivery", "closed", "cancelled", "pending", "confirmed", "completed"] as const;

export function clientDownloadPermitted(event: Pick<StudioEvent, "downloadsEnabled" | "downloadPermissionStatus">) {
  return event.downloadsEnabled === true && event.downloadPermissionStatus === "approved";
}

export function assertClientGalleryUnlocked(event: Pick<StudioEvent, "selectionsLocked">) {
  if (event.selectionsLocked) {
    throw new ForbiddenError("Your selection has been submitted. This gallery is locked.");
  }
}

export class PlatformError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PlatformError";
    this.status = status;
  }
}

export type BookingStatus = EventStatus;

export type StudioEvent = {
  id: string;
  clientId: string;
  clientName: string;
  parentEventId: string | null;
  name: string;
  type: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  location: string;
  contactPhone: string;
  notes: string;
  internalNotes: string;
  status: BookingStatus;
  totalAmount: number;
  advancePayment: number;
  amountPaid: number;
  paymentStatus: (typeof PAYMENT_STATUSES)[number];
  pendingBalance: number;
  galleryExpiryDate: string;
  videoExpiryDate: string;
  watermarkEnabled: boolean;
  allowGalleryZip: boolean;
  allowVideoDownloads: boolean;
  archived: boolean;
  team: { role: string; name: string }[];
  selectionLimit: number;
  favouriteLimit: number;
  favouriteCount: number;
  selectionEnabled: boolean;
  downloadsEnabled: boolean;
  downloadPermissionStatus: "none" | "pending" | "approved" | "rejected";
  downloadRequestAt: number | null;
  downloadResolvedAt: number | null;
  downloadResolvedBy: string | null;
  selectionCompletionAckAt: number | null;
  selectionsLocked: boolean;
  selectionCompletedAt: number | null;
  lastSubmittedAt: number | null;
  galleryReopenedAt: number | null;
  galleryReopenReason: string;
  galleryReopenedBy: string | null;
  selectionDeadline: string;
  selectionCount: number;
  mediaCount: number;
  galleryReadyAt: number | null;
  photosUploadNotifiedAt: number | null;
  photosUploadNotifiedMediaCount: number;
  downloadLimit: number;
  downloadCount: number;
  createdAt: number;
  updatedAt: number;
};

export type ClientProfile = {
  id: string;
  bookingId: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  brideName: string;
  groomName: string;
  bridePhone: string;
  groomPhone: string;
  notes: string;
  internalNotes: string;
  status: "active" | "inactive";
  galleryStatus: "ongoing_selection" | "album_issued";
  relationshipStatus?: (typeof CLIENT_RELATIONSHIP_STATUSES)[number];
  archived: boolean;
  profilePhotoKey: string | null;
  createdAt: number;
  updatedAt: number;
};

type MediaItem = {
  assetId: string;
  eventId: string;
  subGalleryId: string;
  filename: string;
  contentType: string;
  size: number;
  status: string;
  createdAt: number;
  selected: boolean;
  favourite: boolean;
};

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function platformErrorResponse(error: unknown) {
  if (
    error instanceof UnauthorizedError ||
    error instanceof ForbiddenError ||
    error instanceof InvalidEventIdError ||
    error instanceof ServiceUnavailableError ||
    error instanceof PlatformError
  ) {
    return json({ error: error.message }, error.status);
  }
  return json({ error: "Request failed." }, 500);
}

export async function handlePlatform(request: Request, work: () => Promise<unknown>) {
  return runWithFirestoreRequestScope(request, async () => {
    try {
      const payload = await work();
      publishRequestFirestoreReads();
      return json(payload);
    } catch (error) {
      publishRequestFirestoreReads();
      if (process.env.NODE_ENV === "development") {
        const code = typeof error === "object" && error && "code" in error ? (error as { code: unknown }).code : undefined;
        const headline = error instanceof Error ? error.message.split("\n")[0] : String(error);
        console.error("[platform]", error instanceof Error ? error.name : typeof error, code ?? "", headline);
      }
      const mapped = mapInfrastructureError(error);
      if (mapped) return platformErrorResponse(mapped);
      return platformErrorResponse(error);
    }
  });
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new PlatformError(400, "Request details are required.");
  }
}

export async function currentSession(request: Request) {
  const existing = cachedSession();
  if (existing) return existing;
  const user = await requireAuthenticatedUser(request);
  let snapshot;
  try {
    snapshot = await adminDb.collection("users").doc(user.uid).get();
  } catch (error) {
    throw mapInfrastructureError(error) ?? error;
  }
  recordFirestoreRead("users.session", snapshot.exists ? 1 : 0);
  const data = snapshot.data();
  if (!snapshot.exists || (data?.role !== "owner" && data?.role !== "staff" && data?.role !== "client")) {
    throw new ForbiddenError("This account does not have portal access.");
  }
  if (data.status !== "active") throw new ForbiddenError("This account is inactive.");
  const session = {
    uid: user.uid,
    email: user.email ?? String(data.email ?? ""),
    role: data.role as "owner" | "staff" | "client",
    name: String(data.name ?? ""),
    status: "active" as const,
    passwordChangeRequired: data.role === "client" && data.passwordChangeRequired === true,
  };
  setCachedSession(session);
  return session;
}

export async function requireStaff(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "staff" && session.role !== "owner") throw new ForbiddenError("Active staff access is required.");
  return session;
}

export async function requireOwner(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "owner") throw new ForbiddenError("Owner access is required.");
  return session;
}

async function requireClient(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "client") throw new ForbiddenError("Client access is required.");
  return session;
}

function text(value: unknown, label: string, max = 180) {
  if (typeof value !== "string") throw new PlatformError(400, `${label} is required.`);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) throw new PlatformError(400, `${label} is required.`);
  return trimmed;
}

function optionalText(value: unknown, max = 2000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function money(value: unknown, label: string) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100_000_000) {
    throw new PlatformError(400, `${label} must be a valid amount.`);
  }
  return Math.round(value * 100) / 100;
}

function dateValue(value: unknown) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
    throw new PlatformError(400, "A valid event date is required.");
  }
  return value;
}

function timeValue(value: unknown) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || !TIME_PATTERN.test(value)) {
    throw new PlatformError(400, "Start time must use HH:MM.");
  }
  return value;
}

function statusValue(value: unknown): BookingStatus {
  if (typeof value !== "string") throw new PlatformError(400, "A valid booking status is required.");
  const normalized = normalizeEventStatus(value);
  if (!STATUSES.includes(normalized as (typeof STATUSES)[number]) && !STATUSES.includes(value as (typeof STATUSES)[number])) {
    throw new PlatformError(400, "A valid booking status is required.");
  }
  return normalized;
}

function teamValue(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new PlatformError(400, "Team assignments are invalid.");
  return value.slice(0, 20).map((item) => {
    if (!item || typeof item !== "object") throw new PlatformError(400, "Team assignments are invalid.");
    const role = (item as { role?: unknown }).role;
    const name = optionalText((item as { name?: unknown }).name, 120);
    if (typeof role !== "string" || !ROLES.includes(role as (typeof ROLES)[number]) || !name) {
      throw new PlatformError(400, "Each team assignment needs a role and a name.");
    }
    return { role, name };
  });
}

function limitValue(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5000) {
    throw new PlatformError(400, "Selection limit must be between 1 and 5000.");
  }
  return value;
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

export function eventFrom(id: string, data: FirebaseFirestore.DocumentData): StudioEvent {
  const totalAmount = Number(data.totalAmount ?? 0);
  const amountPaid = Number(data.amountPaid ?? data.advancePayment ?? 0);
  const advancePayment = amountPaid;
  const paymentStatus = PAYMENT_STATUSES.includes(data.paymentStatus) ? data.paymentStatus : amountPaid <= 0 ? "pending" : amountPaid >= totalAmount ? "paid" : "partially_paid";
  return {
    id,
    clientId: String(data.clientId ?? ""),
    clientName: String(data.clientName ?? ""),
    parentEventId: data.parentEventId ? String(data.parentEventId) : null,
    name: String(data.name ?? ""),
    type: String(data.type ?? ""),
    date: String(data.date ?? ""),
    startTime: String(data.startTime ?? ""),
    endTime: String(data.endTime ?? ""),
    venue: String(data.venue ?? ""),
    location: String(data.location ?? ""),
    contactPhone: String(data.contactPhone ?? ""),
    notes: String(data.notes ?? ""),
    internalNotes: String(data.internalNotes ?? ""),
    status: normalizeEventStatus(data.status),
    totalAmount,
    advancePayment,
    amountPaid,
    paymentStatus,
    pendingBalance: Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100),
    galleryExpiryDate: String(data.galleryExpiryDate ?? ""),
    videoExpiryDate: String(data.videoExpiryDate ?? ""),
    watermarkEnabled: data.watermarkEnabled === true,
    allowGalleryZip: data.allowGalleryZip === true,
    allowVideoDownloads: data.allowVideoDownloads === true,
    archived: data.archived === true,
    team: Array.isArray(data.team) ? data.team : [],
    selectionLimit: Number(data.selectionLimit ?? 50),
    favouriteLimit: Number(data.favouriteLimit ?? 50),
    favouriteCount: Number(data.favouriteCount ?? 0),
    selectionEnabled: data.selectionEnabled !== false,
    downloadsEnabled: data.downloadsEnabled === true,
    downloadPermissionStatus: ["none", "pending", "approved", "rejected"].includes(String(data.downloadPermissionStatus))
      ? (data.downloadPermissionStatus as StudioEvent["downloadPermissionStatus"])
      : data.downloadsEnabled === true
        ? "approved"
        : "none",
    downloadRequestAt: typeof data.downloadRequestAt === "number" ? data.downloadRequestAt : null,
    downloadResolvedAt: typeof data.downloadResolvedAt === "number" ? data.downloadResolvedAt : null,
    downloadResolvedBy: typeof data.downloadResolvedBy === "string" ? data.downloadResolvedBy : null,
    selectionCompletionAckAt: typeof data.selectionCompletionAckAt === "number" ? data.selectionCompletionAckAt : null,
    selectionsLocked: data.selectionsLocked === true,
    selectionCompletedAt: typeof data.selectionCompletedAt === "number" ? data.selectionCompletedAt : null,
    lastSubmittedAt: typeof data.lastSubmittedAt === "number" ? data.lastSubmittedAt : null,
    galleryReopenedAt: typeof data.galleryReopenedAt === "number" ? data.galleryReopenedAt : null,
    galleryReopenReason: typeof data.galleryReopenReason === "string" ? data.galleryReopenReason : "",
    galleryReopenedBy: typeof data.galleryReopenedBy === "string" ? data.galleryReopenedBy : null,
    selectionDeadline: String(data.selectionDeadline ?? ""),
    selectionCount: Number(data.selectionCount ?? 0),
    mediaCount: Number(data.mediaCount ?? 0),
    galleryReadyAt: typeof data.galleryReadyAt === "number" ? data.galleryReadyAt : null,
    photosUploadNotifiedAt: typeof data.photosUploadNotifiedAt === "number" ? data.photosUploadNotifiedAt : null,
    photosUploadNotifiedMediaCount: Number(data.photosUploadNotifiedMediaCount ?? 0),
    downloadLimit: Number(data.downloadLimit ?? 0),
    downloadCount: Number(data.downloadCount ?? 0),
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

export function clientFrom(id: string, data: FirebaseFirestore.DocumentData): ClientProfile {
  return {
    id,
    bookingId: String(data.bookingId ?? id.slice(0, 8).toUpperCase()),
    name: String(data.name ?? ""),
    email: String(data.email ?? ""),
    phone: String(data.phone ?? ""),
    address: String(data.address ?? ""),
    brideName: String(data.brideName ?? ""),
    groomName: String(data.groomName ?? ""),
    bridePhone: String(data.bridePhone ?? ""),
    groomPhone: String(data.groomPhone ?? ""),
    notes: String(data.notes ?? ""),
    internalNotes: String(data.internalNotes ?? ""),
    status: data.status === "inactive" ? "inactive" : "active",
    galleryStatus: data.galleryStatus === "album_issued" ? "album_issued" : "ongoing_selection",
    relationshipStatus: CLIENT_RELATIONSHIP_STATUSES.includes(
      data.relationshipStatus as (typeof CLIENT_RELATIONSHIP_STATUSES)[number],
    )
      ? (data.relationshipStatus as (typeof CLIENT_RELATIONSHIP_STATUSES)[number])
      : undefined,
    archived: data.archived === true,
    profilePhotoKey: data.profilePhotoKey ? String(data.profilePhotoKey) : null,
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

export async function listEvents() {
  const cached = cachedListEvents<StudioEvent>();
  if (cached) return cached;
  const snapshot = await adminDb.collection("events").get();
  recordFirestoreRead("events.list", snapshot.size);
  const events = snapshot.docs.map((doc) => eventFrom(doc.id, doc.data())).sort((a, b) => a.date.localeCompare(b.date) || b.createdAt - a.createdAt);
  setCachedListEvents(events);
  return events;
}

export async function listClientProfiles() {
  const snapshot = await adminDb.collection("clients").get();
  recordFirestoreRead("clients.list", snapshot.size);
  return snapshot.docs.map((doc) => clientFrom(doc.id, doc.data())).sort((a, b) => b.createdAt - a.createdAt);
}

async function listClients() {
  return listClientProfiles();
}

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function dashboard(request: Request) {
  const staff = await requireStaff(request);
  const [clients, events, enquiriesSnap, enquiriesFollowUpSnap, enquiryTotal] = await Promise.all([
    listClients(),
    listEvents(),
    adminDb.collection("enquiries").where("status", "==", "new").get(),
    adminDb.collection("enquiries").where("status", "==", "follow_up").get(),
    adminDb.collection("enquiries").count().get(),
  ]);
  recordFirestoreRead("enquiries.status.new", enquiriesSnap.size);
  recordFirestoreRead("enquiries.status.follow_up", enquiriesFollowUpSnap.size);
  recordFirestoreRead("enquiries.count", 1);
  const today = todayKey();
  const active = events.filter((event) => event.status !== "cancelled" && !event.archived);
  const revenue = events.reduce((sum, event) => sum + event.totalAmount, 0);
  const collected = events.reduce((sum, event) => sum + event.amountPaid, 0);
  const photosUploaded = events.reduce((sum, event) => sum + event.mediaCount, 0);
  return {
    totalClients: clients.length,
    totalEvents: events.length,
    totalEnquiries: enquiryTotal.data().count,
    newEnquiries: enquiriesSnap.size,
    followUpEnquiries: enquiriesFollowUpSnap.size,
    quotationSent: events.filter((event) => event.status === "quotation_sent").length,
    confirmedBookings: events.filter((event) => event.status === "booking_confirmed" || event.status === "confirmed").length,
    upcoming: active.filter((event) => event.date >= today && !["event_completed", "completed", "closed", "final_delivery"].includes(event.status)).length,
    pending: events.filter((event) => ["enquiry", "pending", "follow_up"].includes(event.status)).length,
    confirmed: events.filter((event) => event.status === "booking_confirmed" || event.status === "confirmed").length,
    completed: events.filter((event) => ["event_completed", "completed", "closed", "final_delivery"].includes(event.status)).length,
    cancelled: events.filter((event) => event.status === "cancelled").length,
    galleries: events.filter((event) => event.mediaCount > 0).length,
    photosUploaded,
    selectionsComplete: events.filter((event) => event.selectionsLocked).length,
    pendingSelections: events.filter((event) => event.selectionEnabled && !event.selectionsLocked && event.mediaCount > 0).length,
    pendingPayments: events.filter((event) => event.paymentStatus !== "paid" && event.totalAmount > 0).length,
    totalRevenue: Math.round(revenue * 100) / 100,
    amountCollected: Math.round(collected * 100) / 100,
    outstandingBalance: Math.round(Math.max(0, revenue - collected) * 100) / 100,
    albumPendingApproval: events.filter((event) => event.status === "client_approval").length,
    recentClients: clients.slice(0, 6),
    upcomingEvents: active.filter((event) => event.date >= today && !["event_completed", "completed", "closed"].includes(event.status)).slice(0, 6),
    recentActivity: (
      await adminDb.collection("activityLogs").orderBy("createdAt", "desc").limit(8).get().then((snap) => {
        recordFirestoreRead("activityLogs.recent", snap.size);
        return snap;
      })
    ).docs.map((doc) => ({ id: doc.id, ...doc.data() })),
    staffName: staff.name,
  };
}

export async function getClients(request: Request, search: string) {
  await requireStaff(request);
  const needle = search.trim().toLowerCase();
  const clients = await listClients();
  if (!needle) return clients;
  return clients.filter((client) =>
    `${client.name} ${client.email} ${client.phone} ${client.bookingId} ${client.id} ${client.brideName} ${client.groomName} ${client.address}`.toLowerCase().includes(needle),
  );
}

export async function createClient(request: Request, body: unknown) {
  const staff = await requireStaff(request);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Client details are required.");
  const record = body as Record<string, unknown>;
  const name = text(record.name, "Client name");
  const email = text(record.email, "Email", 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PlatformError(400, "A valid email is required.");
  const phone = optionalText(record.phone, 40);
  const notes = optionalText(record.notes);
  const internalNotes = optionalText(record.internalNotes);
  const address = optionalText(record.address, 500);
  const brideName = optionalText(record.brideName, 120);
  const groomName = optionalText(record.groomName, 120);
  const bridePhone = optionalText(record.bridePhone, 40);
  const groomPhone = optionalText(record.groomPhone, 40);
  const bookingId = `DD-${Date.now().toString(36).toUpperCase()}`;
  const password = randomBytes(9).toString("base64url");
  let uid = "";
  try {
    const created = await adminAuth.createUser({ email, password, displayName: name });
    uid = created.uid;
    const now = Date.now();
    const profile = {
      name,
      email,
      phone,
      address,
      brideName,
      groomName,
      bridePhone,
      groomPhone,
      notes,
      internalNotes,
      bookingId,
      status: "active",
      galleryStatus: "ongoing_selection",
      createdAt: now,
      updatedAt: now,
    };
    await adminDb
      .collection("users")
      .doc(uid)
      .set({ role: "client", status: "active", name, email, createdAt: now, passwordChangeRequired: true });
    await adminDb.collection("clients").doc(uid).set(profile);
    await logActivity({ type: "client_created", clientId: uid, actorUid: staff.uid, actorRole: "staff" });
    return { client: clientFrom(uid, profile), temporaryPassword: password };
  } catch (error) {
    if (uid) await adminAuth.deleteUser(uid).catch(() => undefined);
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "auth/email-already-exists") throw new PlatformError(409, "A client with this email already exists.");
    throw new PlatformError(400, "The client account could not be created.");
  }
}

export async function getClient(request: Request, clientId: string) {
  await requireStaff(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const snapshot = await adminDb.collection("clients").doc(clientId).get();
  if (!snapshot.exists) throw new PlatformError(404, "Client was not found.");
  const events = (await listEvents()).filter((event) => event.clientId === clientId);
  const activity = await listClientActivity(clientId, 40);
  return { client: clientFrom(clientId, snapshot.data() ?? {}), events, activity };
}

export async function updateClient(request: Request, clientId: string, body: unknown) {
  const staff = await requireStaff(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const snapshot = await adminDb.collection("clients").doc(clientId).get();
  if (!snapshot.exists) throw new PlatformError(404, "Client was not found.");
  if (!body || typeof body !== "object") throw new PlatformError(400, "Client details are required.");
  const record = body as Record<string, unknown>;
  const current = clientFrom(clientId, snapshot.data() ?? {});
  const name = text(record.name ?? current.name, "Client name");
  const email = text(record.email ?? current.email, "Email").toLowerCase();
  const phone = optionalText(record.phone ?? current.phone, 40);
  const address = optionalText(record.address ?? current.address, 500);
  const brideName = optionalText(record.brideName ?? current.brideName, 120);
  const groomName = optionalText(record.groomName ?? current.groomName, 120);
  const bridePhone = optionalText(record.bridePhone ?? current.bridePhone, 40);
  const groomPhone = optionalText(record.groomPhone ?? current.groomPhone, 40);
  const notes = optionalText(record.notes ?? current.notes);
  const internalNotes = optionalText(record.internalNotes ?? current.internalNotes);
  const status = record.status === "inactive" ? "inactive" : "active";
  const relationshipStatus = CLIENT_RELATIONSHIP_STATUSES.includes(record.relationshipStatus as (typeof CLIENT_RELATIONSHIP_STATUSES)[number])
    ? (record.relationshipStatus as (typeof CLIENT_RELATIONSHIP_STATUSES)[number])
    : current.relationshipStatus;
  try {
    await adminAuth.updateUser(clientId, { email, displayName: name, disabled: status === "inactive" });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "auth/email-already-exists") throw new PlatformError(409, "A client with this email already exists.");
    throw new PlatformError(400, "The client account could not be updated.");
  }
  const updatedAt = Date.now();
  await adminDb.collection("clients").doc(clientId).update({
    name,
    email,
    phone,
    address,
    brideName,
    groomName,
    bridePhone,
    groomPhone,
    notes,
    internalNotes,
    status,
    ...(relationshipStatus ? { relationshipStatus } : {}),
    updatedAt,
  });
  await adminDb.collection("users").doc(clientId).set({ role: "client", status, name, email }, { merge: true });
  await logActivity({ type: "client_updated", clientId, actorUid: staff.uid, actorRole: "staff" });
  if (name !== current.name) {
    const events = await adminDb.collection("events").where("clientId", "==", clientId).get();
    await Promise.all(events.docs.map((doc) => doc.ref.update({ clientName: name, updatedAt })));
  }
  return clientFrom(clientId, {
    ...current,
    name,
    email,
    phone,
    address,
    brideName,
    groomName,
    bridePhone,
    groomPhone,
    notes,
    internalNotes,
    status,
    relationshipStatus,
    updatedAt,
  });
}

function eventInput(body: unknown, current?: StudioEvent) {
  if (!body || typeof body !== "object") throw new PlatformError(400, "Event details are required.");
  const record = body as Record<string, unknown>;
  const totalAmount = money(record.totalAmount ?? current?.totalAmount ?? 0, "Total amount");
  const advancePayment = money(record.advancePayment ?? current?.advancePayment ?? 0, "Advance payment");
  if (advancePayment > totalAmount) throw new PlatformError(400, "Advance payment cannot exceed the total amount.");
  const selectionLimit = limitValue(record.selectionLimit ?? current?.selectionLimit ?? 50);
  return {
    clientId: text(record.clientId ?? current?.clientId, "Client", 128),
    parentEventId: record.parentEventId === null ? null : optionalText(record.parentEventId ?? current?.parentEventId ?? "", 128) || null,
    name: text(record.name ?? current?.name, "Event name"),
    type: text(record.type ?? current?.type, "Event type"),
    date: dateValue(record.date ?? current?.date),
    startTime: timeValue(record.startTime ?? current?.startTime ?? ""),
    endTime: timeValue(record.endTime ?? current?.endTime ?? ""),
    venue: optionalText(record.venue ?? current?.venue, 240),
    location: optionalText(record.location ?? current?.location, 240),
    contactPhone: optionalText(record.contactPhone ?? current?.contactPhone, 40),
    notes: optionalText(record.notes ?? current?.notes),
    internalNotes: optionalText(record.internalNotes ?? current?.internalNotes),
    status: statusValue(record.status ?? current?.status ?? "enquiry"),
    totalAmount,
    advancePayment,
    pendingBalance: Math.round((totalAmount - advancePayment) * 100) / 100,
    galleryExpiryDate:
      record.galleryExpiryDate === null
        ? ""
        : record.galleryExpiryDate === "" || record.galleryExpiryDate === undefined
          ? current?.galleryExpiryDate ?? ""
          : dateValue(record.galleryExpiryDate),
    videoExpiryDate: record.videoExpiryDate === "" || record.videoExpiryDate === undefined ? current?.videoExpiryDate ?? "" : dateValue(record.videoExpiryDate),
    watermarkEnabled: flag(record.watermarkEnabled, current?.watermarkEnabled ?? false),
    allowGalleryZip: flag(record.allowGalleryZip, current?.allowGalleryZip ?? false),
    allowVideoDownloads: flag(record.allowVideoDownloads, current?.allowVideoDownloads ?? false),
    archived: flag(record.archived, current?.archived ?? false),
    team: teamValue(record.team ?? current?.team ?? []),
    selectionLimit,
    selectionEnabled: flag(record.selectionEnabled, current?.selectionEnabled ?? true),
    downloadsEnabled: flag(record.downloadsEnabled, current?.downloadsEnabled ?? false),
    selectionsLocked: flag(record.selectionsLocked, current?.selectionsLocked ?? false),
    selectionDeadline: record.selectionDeadline === "" || record.selectionDeadline === undefined ? current?.selectionDeadline ?? "" : dateValue(record.selectionDeadline),
    downloadLimit: downloadLimitValue(record.downloadLimit, current?.downloadLimit ?? 0),
  };
}

function downloadLimitValue(value: unknown, fallback: number) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 50_000) {
    throw new PlatformError(400, "Download limit must be between 0 and 50000 (0 = unlimited).");
  }
  return value;
}

async function ensureStaffMember(eventId: string, uid: string) {
  const ref = adminDb.collection("events").doc(eventId).collection("members").doc(uid);
  const snapshot = await ref.get();
  if (!snapshot.exists) await ref.set({ role: "owner", createdAt: Date.now() });
}

export async function getEvents(request: Request, search: string) {
  await requireStaff(request);
  const needle = search.trim().toLowerCase();
  const events = await listEvents();
  if (!needle) return events;
  return events.filter((event) => `${event.name} ${event.clientName} ${event.type} ${event.location} ${event.status}`.toLowerCase().includes(needle));
}

export async function createEvent(request: Request, body: unknown) {
  const staff = await requireStaff(request);
  const input = eventInput(body);
  if (!ID_PATTERN.test(input.clientId)) throw new PlatformError(400, "A valid client is required.");
  const client = await adminDb.collection("clients").doc(input.clientId).get();
  if (!client.exists) throw new PlatformError(400, "A valid client is required.");
  const sameSlot = (await listEvents()).find(
    (event) => event.clientId === input.clientId && event.date === input.date && event.name.toLowerCase() === input.name.toLowerCase() && event.status !== "cancelled",
  );
  if (sameSlot) throw new PlatformError(409, "This client already has an event with that name on this date.");
  const id = crypto.randomUUID();
  const now = Date.now();
  const amountPaid = input.advancePayment;
  const record = {
    ...input,
    clientName: String(client.data()?.name ?? ""),
    amountPaid,
    paymentStatus: amountPaid <= 0 ? "pending" : amountPaid >= input.totalAmount ? "paid" : "partially_paid",
    selectionCompletedAt: null,
    lastSubmittedAt: null,
    selectionCount: 0,
    mediaCount: 0,
    downloadCount: 0,
    downloadLimit: input.downloadLimit ?? 0,
    createdAt: now,
    updatedAt: now,
  };
  await adminDb.collection("events").doc(id).set(record);
  await ensureStaffMember(id, staff.uid);
  const skipDefault =
    body && typeof body === "object" && (body as Record<string, unknown>).skipDefaultSubGallery === true;
  await Promise.all([...(skipDefault ? [] : [ensureDefaultSubGallery(id)]), getOrCreateAlbum(id)]);
  await logActivity({ type: "event_created", clientId: input.clientId, eventId: id, actorUid: staff.uid, actorRole: "staff" });
  return eventFrom(id, record);
}

export async function ownedEvent(request: Request, eventId: string) {
  const staff = await requireStaff(request);
  if (!ID_PATTERN.test(eventId)) throw new PlatformError(404, "Event was not found.");
  const cached = cachedEvent<StudioEvent>(eventId);
  if (cached) return { staff, event: cached };
  const snapshot = await adminDb.collection("events").doc(eventId).get();
  recordFirestoreRead("events.doc", snapshot.exists ? 1 : 0);
  if (!snapshot.exists) throw new PlatformError(404, "Event was not found.");
  const event = eventFrom(eventId, snapshot.data() ?? {});
  setCachedEvent(eventId, event);
  return { staff, event };
}

export async function getEvent(request: Request, eventId: string) {
  const { event } = await ownedEvent(request, eventId);
  const [media, selections, favourites, subGalleries, payments, album] = await Promise.all([
    eventMedia(eventId),
    selectedIds(eventId),
    favouriteIds(eventId),
    listSubGalleries(eventId, { ensureDefault: false }),
    listEventPayments(eventId),
    getOrCreateAlbum(eventId),
  ]);
  return {
    event,
    subGalleries,
    payments,
    album,
    media: media.map((item) => ({ ...item, selected: selections.has(item.assetId), favourite: favourites.has(item.assetId) })),
    selections: [...selections],
    favourites: [...favourites],
  };
}

export async function updateEvent(request: Request, eventId: string, body: unknown) {
  const { event } = await ownedEvent(request, eventId);
  const input = eventInput(body, event);
  if (!ID_PATTERN.test(input.clientId)) throw new PlatformError(400, "A valid client is required.");
  const client = await adminDb.collection("clients").doc(input.clientId).get();
  if (!client.exists) throw new PlatformError(400, "A valid client is required.");
  if (input.selectionLimit < event.selectionCount) {
    throw new PlatformError(400, "Selection limit cannot be lower than the number already selected.");
  }
  const updatedAt = Date.now();
  const patch = { ...input, clientName: String(client.data()?.name ?? ""), updatedAt };
  await adminDb.collection("events").doc(eventId).update(patch);
  if (event.galleryExpiryDate !== input.galleryExpiryDate) {
    const { scheduleGalleryNotification, notifyGalleryExpiryUpdated } = await import("./studio/gallery-event-notifications");
    scheduleGalleryNotification(async () => {
      await notifyGalleryExpiryUpdated({
        clientId: input.clientId,
        eventId,
        previousExpiry: event.galleryExpiryDate,
        nextExpiry: input.galleryExpiryDate,
      });
    });
  }
  return eventFrom(eventId, { ...event, ...patch });
}

export async function deleteEvent(request: Request, eventId: string) {
  const session = await requireStaff(request);
  await ownedEvent(request, eventId);
  try {
    const { permanentlyDeleteGallery } = await import("./studio/gallery-permanent-delete");
    return await permanentlyDeleteGallery(eventId, session.uid);
  } catch (error) {
    if (error instanceof EventCleanupError) {
      throw new PlatformError(error.message === "Event was not found." ? 404 : 503, error.message);
    }
    throw error;
  }
}

export async function advanceEventDeletionJob(request: Request, eventId: string, jobId: string) {
  const session = await requireStaff(request);
  await ownedEvent(request, eventId);
  const { adminDb } = await import("./firebase-admin");
  const ID = /^[A-Za-z0-9_-]{1,128}$/;
  if (!ID.test(jobId)) throw new PlatformError(404, "Deletion job was not found.");
  const snap = await adminDb.collection("galleryDeletionJobs").doc(jobId).get();
  if (!snap.exists || String(snap.data()?.eventId ?? "") !== eventId) {
    throw new PlatformError(404, "Deletion job was not found.");
  }
  try {
    const { advanceGalleryDeletionJob } = await import("./studio/gallery-deletion-job");
    return await advanceGalleryDeletionJob(jobId, session.uid);
  } catch (error) {
    if (error instanceof EventCleanupError) {
      throw new PlatformError(error.message === "Event was not found." ? 404 : 503, error.message);
    }
    throw error;
  }
}

export async function unlockSelection(request: Request, eventId: string) {
  await ownedEvent(request, eventId);
  const updatedAt = Date.now();
  await adminDb.collection("events").doc(eventId).update({ selectionsLocked: false, selectionCompletedAt: null, updatedAt });
  return { selectionsLocked: false };
}

async function eventMedia(eventId: string, subGalleryId?: string): Promise<MediaItem[]> {
  const assets = adminDb.collection("events").doc(eventId).collection("assets");
  const snapshot = subGalleryId
    ? await assets.where("status", "==", "completed").where("subGalleryId", "==", subGalleryId).get()
    : await assets.where("status", "==", "completed").get();
  recordFirestoreRead(subGalleryId ? "events.assets.folder" : "events.assets.completed", snapshot.size);
  return snapshot.docs
    .map((doc) => ({
      assetId: doc.id,
      eventId,
      subGalleryId: String(doc.data().subGalleryId ?? "main"),
      filename: String(doc.data().originalFilename ?? "upload"),
      contentType: String(doc.data().contentType ?? ""),
      size: Number(doc.data().size ?? 0),
      status: String(doc.data().status ?? ""),
      createdAt: Number(doc.data().createdAt ?? 0),
      selected: false,
      favourite: doc.data().favourite === true,
    }))
    .filter((item) => item.status === "completed" && (!subGalleryId || item.subGalleryId === subGalleryId))
    .sort((a, b) => b.createdAt - a.createdAt);
}

async function selectedIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("selections").get();
  recordFirestoreRead("events.selections", snapshot.size);
  return new Set(snapshot.docs.map((doc) => doc.id));
}

async function favouriteIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("favourites").get();
  recordFirestoreRead("events.favourites", snapshot.size);
  return new Set(snapshot.docs.map((doc) => doc.id));
}

async function downloadedIds(eventId: string, clientId: string) {
  const snapshot = await adminDb
    .collection("events")
    .doc(eventId)
    .collection("downloadHistory")
    .where("clientId", "==", clientId)
    .get();
  return new Set(
    snapshot.docs.map((doc) => String(doc.data().assetId ?? "")).filter((id) => id.length > 0),
  );
}

export async function deleteMedia(request: Request, eventId: string, assetId: string, force = false) {
  await ownedEvent(request, eventId);
  if (!ID_PATTERN.test(assetId)) throw new PlatformError(404, "Media was not found.");
  const ref = adminDb.collection("events").doc(eventId).collection("assets").doc(assetId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new PlatformError(404, "Media was not found.");
  const selection = await adminDb.collection("events").doc(eventId).collection("selections").doc(assetId).get();
  const favourite = await adminDb.collection("events").doc(eventId).collection("favourites").doc(assetId).get();
  const finalPhoto = await adminDb.collection("events").doc(eventId).collection("finalPhotographs").doc(assetId).get();
  if (!force && (selection.exists || favourite.exists || finalPhoto.exists)) {
    if (!finalPhoto.exists) {
      throw new PlatformError(
        409,
        selection.exists && favourite.exists
          ? "This photo is selected and favourited. Confirm forced delete."
          : selection.exists
            ? "This photo is in the album selection. Confirm forced delete."
            : "This photo is favourited. Confirm forced delete.",
      );
    }
    const reasons = [
      selection.exists ? "in the album selection" : "",
      favourite.exists ? "favourited" : "",
      "in the final photographs",
    ].filter(Boolean);
    const detail =
      reasons.length === 1 ? reasons[0] : `${reasons.slice(0, -1).join(", ")} and ${reasons[reasons.length - 1]}`;
    throw new PlatformError(409, `This photo is ${detail}. Confirm forced delete.`);
  }
  const key = snapshot.data()?.key;
  if (typeof key === "string" && key.length > 0) {
    try {
      await deleteStoredObject(key);
    } catch {
      throw new PlatformError(503, "The photo file could not be removed. The gallery record was kept.");
    }
  }
  await ref.delete();
  await adminDb.collection("events").doc(eventId).collection("finalPhotographs").doc(assetId).delete();
  await adminDb.collection("uploadAssets").doc(assetId).delete().catch(() => undefined);
  if (selection.exists) await selection.ref.delete();
  if (favourite.exists) await favourite.ref.delete();
  await adminDb.collection("events").doc(eventId).collection("downloadApprovals").doc(assetId).delete().catch(() => undefined);
  const history = await adminDb.collection("events").doc(eventId).collection("downloadHistory").where("assetId", "==", assetId).get();
  await Promise.all(history.docs.map((doc) => doc.ref.delete()));
  await adminDb.collection("events").doc(eventId).update({
    mediaCount: FieldValue.increment(snapshot.data()?.status === "completed" ? -1 : 0),
    selectionCount: FieldValue.increment(selection.exists ? -1 : 0),
    favouriteCount: FieldValue.increment(favourite.exists ? -1 : 0),
    updatedAt: Date.now(),
  });
  return { deleted: true };
}

export async function clientEvent(request: Request, eventId: string) {
  const session = await requireClient(request);
  if (!ID_PATTERN.test(eventId)) throw new PlatformError(404, "Event was not found.");
  const snapshot = await adminDb.collection("events").doc(eventId).get();
  if (!snapshot.exists) throw new PlatformError(404, "Event was not found.");
  const event = eventFrom(eventId, snapshot.data() ?? {});
  if (event.clientId !== session.uid) throw new PlatformError(404, "Event was not found.");
  const { assertClientGalleryNotExpired } = await import("./studio/gallery-expiry");
  assertClientGalleryNotExpired(event);
  return { session, event };
}

export async function clientHome(request: Request) {
  const session = await requireClient(request);
  const snapshot = await adminDb.collection("events").where("clientId", "==", session.uid).get();
  const events = snapshot.docs
    .map((doc) => eventFrom(doc.id, doc.data()))
    .filter((event) => event.status !== "cancelled" && !event.archived)
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  const galleries = events.map((event) => ({
    id: event.id,
    name: event.name,
    date: event.date,
    location: event.location,
    galleryExpiryDate: event.galleryExpiryDate,
    selectionCount: event.selectionCount,
    selectionLimit: event.selectionLimit,
    selectionsLocked: event.selectionsLocked,
    selectionEnabled: event.selectionEnabled,
    selectionCompletedAt: event.selectionCompletedAt,
  }));
  return {
    name: session.name,
    galleries,
    upcoming: galleries,
    completed: [] as typeof galleries,
  };
}

export async function clientGallery(request: Request, eventId: string, subGalleryId?: string) {
  const { session, event } = await clientEvent(request, eventId);
  assertClientGalleryUnlocked(event);
  const [media, selections, favourites, downloaded, subGalleries, album, approvalMap] = await Promise.all([
    eventMedia(eventId, subGalleryId),
    selectedIds(eventId),
    favouriteIds(eventId),
    downloadedIds(eventId, session.uid),
    listSubGalleries(eventId, { ensureDefault: true }),
    getOrCreateAlbum(eventId),
    import("./studio/selection-downloads").then((mod) => mod.downloadApprovalMap(eventId)),
  ]);
  const downloadApproved = clientDownloadPermitted(event);
  await logActivity({
    type: "gallery_viewed",
    clientId: event.clientId,
    eventId,
    actorUid: session.uid,
    actorRole: "client",
    metadata: { subGalleryId: subGalleryId ?? "all" },
  }).catch(() => undefined);
  return {
    event,
    subGalleries: foldersForClientPortal(subGalleries),
    album,
    media: media.map((item) => {
      const approval = approvalMap.get(item.assetId);
      return {
        ...item,
        selected: selections.has(item.assetId),
        favourite: favourites.has(item.assetId),
        downloaded: downloaded.has(item.assetId),
        downloadable: downloadApproved,
        downloadApprovalStatus: selections.has(item.assetId) ? (approval ?? "none") : undefined,
      };
    }),
    selectedCount: selections.size,
    remaining: Math.max(0, event.selectionLimit - selections.size),
    downloadLimit: event.downloadLimit,
    downloadCount: event.downloadCount,
    downloadsRemaining: event.downloadLimit > 0 ? Math.max(0, event.downloadLimit - event.downloadCount) : null,
    favouriteCount: favourites.size,
    favouriteLimit: event.favouriteLimit,
    favouriteRemaining: Math.max(0, event.favouriteLimit - favourites.size),
    downloadPermissionStatus: event.downloadPermissionStatus,
  };
}

export async function clientSelectedPhotos(request: Request) {
  const session = await requireClient(request);
  const snapshot = await adminDb.collection("events").where("clientId", "==", session.uid).get();
  const events = snapshot.docs
    .map((doc) => eventFrom(doc.id, doc.data()))
    .filter((event) => event.status !== "cancelled" && !event.archived);
  const { downloadApprovalMap } = await import("./studio/selection-downloads");
  const galleries = await Promise.all(
    events.map(async (event) => {
      const [selections, approvals, assets] = await Promise.all([
        selectedIds(event.id),
        downloadApprovalMap(event.id),
        eventMedia(event.id),
      ]);
      const byId = new Map(assets.map((item) => [item.assetId, item]));
      const photos = [...selections]
        .map((assetId) => {
          const item = byId.get(assetId);
          if (!item) return null;
          const approval = approvals.get(assetId) ?? "none";
          return {
            assetId,
            filename: item.filename,
            contentType: item.contentType,
            subGalleryId: item.subGalleryId,
            approval,
            downloadable: clientDownloadPermitted(event) && approval === "approved",
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      return {
        eventId: event.id,
        eventName: event.name,
        downloadPermissionStatus: event.downloadPermissionStatus,
        downloadsEnabled: event.downloadsEnabled,
        downloadRequestAt: event.downloadRequestAt,
        downloadResolvedAt: event.downloadResolvedAt,
        awaiting: photos.filter((photo) => photo.approval === "pending"),
        approved: photos.filter((photo) => photo.approval === "approved"),
        rejected: photos.filter((photo) => photo.approval === "rejected"),
        notRequested: photos.filter((photo) => photo.approval === "none"),
        photos,
      };
    }),
  );
  return { galleries: galleries.filter((gallery) => gallery.photos.length > 0) };
}

export async function staffDownloadRequests(request: Request) {
  await requireStaff(request);
  const { listPendingDownloadRequestsForStaff } = await import("./studio/selection-downloads");
  return { requests: await listPendingDownloadRequestsForStaff() };
}

export async function toggleSelection(request: Request, eventId: string, body: unknown) {
  const { session, event } = await clientEvent(request, eventId);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Selection details are required.");
  const assetId = (body as { assetId?: unknown }).assetId;
  const selected = (body as { selected?: unknown }).selected;
  if (typeof assetId !== "string" || !ID_PATTERN.test(assetId) || typeof selected !== "boolean") {
    throw new PlatformError(400, "Selection details are required.");
  }
  if (!event.selectionEnabled) throw new ForbiddenError("Selection is not open for this event.");
  if (event.selectionsLocked) throw new ForbiddenError("This selection has been submitted and is locked.");
  const asset = await adminDb.collection("events").doc(eventId).collection("assets").doc(assetId).get();
  const contentType = String(asset.data()?.contentType ?? "");
  if (!asset.exists || asset.data()?.status !== "completed" || (!contentType.startsWith("image/") && !contentType.startsWith("video/"))) {
    throw new PlatformError(404, "Media was not found.");
  }
  const selectionRef = adminDb.collection("events").doc(eventId).collection("selections").doc(assetId);
  const count = await adminDb.runTransaction(async (transaction) => {
    const current = await transaction.get(selectionRef);
    const fresh = await transaction.get(adminDb.collection("events").doc(eventId));
    const limit = Number(fresh.data()?.selectionLimit ?? event.selectionLimit);
    const locked = fresh.data()?.selectionsLocked === true;
    const enabled = fresh.data()?.selectionEnabled !== false;
    if (!enabled || locked || fresh.data()?.clientId !== session.uid) {
      throw new ForbiddenError("This selection can no longer be changed.");
    }
    const existingCount = Number(fresh.data()?.selectionCount ?? 0);
    if (selected && current.exists) return existingCount;
    if (!selected && !current.exists) return existingCount;
    if (selected && existingCount >= limit) throw new PlatformError(409, "The selection limit has been reached.");
    if (selected) transaction.set(selectionRef, { clientId: session.uid, selectedAt: Date.now() });
    else transaction.delete(selectionRef);
    const next = existingCount + (selected ? 1 : -1);
    transaction.update(fresh.ref, { selectionCount: next, updatedAt: Date.now() });
    return next;
  });
  return { selected, selectedCount: count, remaining: Math.max(0, event.selectionLimit - count), limit: event.selectionLimit };
}

export async function completeSelection(request: Request, eventId: string, body?: unknown) {
  const { session, event } = await clientEvent(request, eventId);
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const confirmText = String(record.confirmText ?? "");
  const confirmed = record.confirmed === true || confirmText === "COMPLETE SELECTION";
  if (!confirmed) {
    throw new PlatformError(400, "Confirm final submission to continue.");
  }
  const now = Date.now();
  await adminDb.runTransaction(async (transaction) => {
    const ref = adminDb.collection("events").doc(eventId);
    const fresh = await transaction.get(ref);
    if (!fresh.exists || fresh.data()?.clientId !== session.uid) throw new PlatformError(404, "Event was not found.");
    if (fresh.data()?.selectionEnabled === false) throw new ForbiddenError("Selection is not open for this event.");
    if (fresh.data()?.selectionsLocked === true) throw new ForbiddenError("This selection has already been submitted.");
    transaction.update(ref, {
      selectionsLocked: true,
      selectionCompletedAt: now,
      lastSubmittedAt: now,
      selectionCompletionAckAt: null,
      status: "selection_completed",
      updatedAt: now,
    });
  });
  await logActivity({ type: "selection_completed", clientId: session.uid, eventId, actorUid: session.uid, actorRole: "client" });
  const [selections, favourites] = await Promise.all([selectedIds(eventId), favouriteIds(eventId)]);
  const assetsSnap = await adminDb.collection("events").doc(eventId).collection("assets").get();
  let selectedPhotoCount = 0;
  let selectedVideoCount = 0;
  for (const doc of assetsSnap.docs) {
    if (!selections.has(doc.id)) continue;
    const type = String(doc.data().contentType ?? "");
    if (type.startsWith("video/")) selectedVideoCount += 1;
    else selectedPhotoCount += 1;
  }
  const clientSnap = await adminDb.collection("clients").doc(session.uid).get();
  const clientData = clientSnap.data() ?? {};
  await notifySelectionCompleted({
    eventId,
    clientId: session.uid,
    clientName: event.clientName || session.name,
    eventName: event.name,
    brideName: String(clientData.brideName ?? "").trim(),
    groomName: String(clientData.groomName ?? "").trim(),
    completedAt: now,
    albumCount: selections.size,
    selectedPhotoCount,
    selectedVideoCount,
    favouriteCount: favourites.size,
  });
  const { scheduleGalleryNotification, notifySelectionSubmittedEmailWhatsApp } = await import("./studio/gallery-event-notifications");
  scheduleGalleryNotification(() =>
    notifySelectionSubmittedEmailWhatsApp({
      clientId: session.uid,
      eventId,
      clientName: event.clientName || session.name,
      eventName: event.name,
      selectedCount: selections.size,
      completedAt: now,
    }),
  );
  return { selectionsLocked: true, selectionCompletedAt: now };
}

export async function toggleFavourite(request: Request, eventId: string, body: unknown) {
  const { session, event } = await clientEvent(request, eventId);
  assertClientGalleryUnlocked(event);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Favourite details are required.");
  const assetId = (body as { assetId?: unknown }).assetId;
  const favourite = (body as { favourite?: unknown }).favourite;
  if (typeof assetId !== "string" || !ID_PATTERN.test(assetId) || typeof favourite !== "boolean") {
    throw new PlatformError(400, "Favourite details are required.");
  }
  const asset = await adminDb.collection("events").doc(eventId).collection("assets").doc(assetId).get();
  if (!asset.exists || asset.data()?.status !== "completed") throw new PlatformError(404, "Media was not found.");
  const ref = adminDb.collection("events").doc(eventId).collection("favourites").doc(assetId);
  const favouriteCount = await adminDb.runTransaction(async (transaction) => {
    const eventRef = adminDb.collection("events").doc(eventId);
    const fresh = await transaction.get(eventRef);
    const favSnap = await transaction.get(ref);
    const locked = fresh.data()?.selectionsLocked === true;
    if (locked) throw new ForbiddenError("This selection has been submitted and is locked.");
    const limit = Number(fresh.data()?.favouriteLimit ?? event.favouriteLimit);
    const count = Number(fresh.data()?.favouriteCount ?? 0);
    if (favourite && favSnap.exists) return count;
    if (!favourite && !favSnap.exists) return count;
    if (favourite && count >= limit) throw new PlatformError(409, "The favourite limit has been reached.");
    if (favourite) transaction.set(ref, { clientId: session.uid, createdAt: Date.now() });
    else transaction.delete(ref);
    const next = count + (favourite ? 1 : -1);
    transaction.update(eventRef, { favouriteCount: next, updatedAt: Date.now() });
    return next;
  });
  await logActivity({
    type: favourite ? "photo_favourited" : "photo_unfavourited",
    clientId: session.uid,
    eventId,
    actorUid: session.uid,
    actorRole: "client",
    metadata: { assetId },
  });
  return { favourite, favouriteCount, favouriteLimit: event.favouriteLimit, remaining: Math.max(0, event.favouriteLimit - favouriteCount) };
}

export async function moveMediaAsset(request: Request, eventId: string, assetId: string, subGalleryId: string) {
  await ownedEvent(request, eventId);
  if (!ID_PATTERN.test(assetId) || !ID_PATTERN.test(subGalleryId)) throw new PlatformError(400, "Invalid media or folder.");
  const folder = await adminDb.collection("events").doc(eventId).collection("subGalleries").doc(subGalleryId).get();
  if (!folder.exists) throw new PlatformError(404, "Folder was not found.");
  const assetRef = adminDb.collection("events").doc(eventId).collection("assets").doc(assetId);
  const asset = await assetRef.get();
  if (!asset.exists) throw new PlatformError(404, "Media was not found.");
  await assetRef.update({ subGalleryId, updatedAt: Date.now() });
  return { assetId, subGalleryId };
}

export async function archiveClient(request: Request, clientId: string, archived: boolean) {
  const staff = await requireStaff(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  await adminDb.collection("clients").doc(clientId).update({ archived, updatedAt: Date.now() });
  await logActivity({ type: archived ? "client_archived" : "client_restored", clientId, actorUid: staff.uid, actorRole: "staff" });
  return { archived };
}

export async function archiveEvent(request: Request, eventId: string, archived: boolean) {
  const { staff, event } = await ownedEvent(request, eventId);
  await adminDb.collection("events").doc(eventId).update({ archived, updatedAt: Date.now() });
  await logActivity({
    type: archived ? "event_archived" : "event_restored",
    clientId: event.clientId,
    eventId,
    actorUid: staff.uid,
    actorRole: "staff",
  });
  return { archived };
}

export async function completeClientPasswordChange(request: Request, body: unknown) {
  const session = await requireClient(request);
  if (!body || typeof body !== "object") throw new PlatformError(400, "A new password is required.");
  const password = String((body as { password?: unknown }).password ?? "");
  if (password.length < 8 || password.length > 128) {
    throw new PlatformError(400, "Choose a password between 8 and 128 characters.");
  }
  const userSnap = await adminDb.collection("users").doc(session.uid).get();
  if (userSnap.data()?.passwordChangeRequired !== true) {
    throw new PlatformError(409, "A password change is not required for this account.");
  }
  await adminAuth.updateUser(session.uid, { password });
  await adminDb.collection("users").doc(session.uid).update({
    passwordChangeRequired: false,
    updatedAt: Date.now(),
  });
  return { passwordChangeRequired: false };
}

export async function resetClientPassword(request: Request, clientId: string) {
  await requireOwner(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const client = await adminDb.collection("clients").doc(clientId).get();
  if (!client.exists) throw new PlatformError(404, "Client was not found.");
  const email = String(client.data()?.email ?? "");
  const link = await adminAuth.generatePasswordResetLink(email);
  return { resetLink: link };
}

export async function mediaUrl(request: Request, assetId: string, download: boolean) {
  const session = await currentSession(request);
  if (!ID_PATTERN.test(assetId)) throw new PlatformError(404, "Media was not found.");
  const lookup = await adminDb.collection("uploadAssets").doc(assetId).get();
  const eventId = lookup.data()?.eventId;
  if (!lookup.exists || typeof eventId !== "string") throw new PlatformError(404, "Media was not found.");
  const eventSnap = await adminDb.collection("events").doc(eventId).get();
  if (!eventSnap.exists) throw new PlatformError(404, "Media was not found.");
  const event = eventFrom(eventId, eventSnap.data() ?? {});
  if (session.role === "client" && event.clientId !== session.uid) throw new PlatformError(404, "Media was not found.");
  if (session.role === "client") {
    const { assertClientGalleryNotExpired } = await import("./studio/gallery-expiry");
    assertClientGalleryNotExpired(event);
    assertClientGalleryUnlocked(event);
  }
  const asset = await adminDb.collection("events").doc(eventId).collection("assets").doc(assetId).get();
  const key = asset.data()?.key;
  if (!asset.exists || asset.data()?.status !== "completed" || typeof key !== "string") {
    throw new PlatformError(404, "Media was not found.");
  }
  let objectKey = key;
  if (session.role === "client" && !download) {
    throw new ForbiddenError("Use gallery previews to view photographs. Downloads require studio approval.");
  }
  if (session.role === "client" && download) {
    if (!clientDownloadPermitted(event)) {
      throw new ForbiddenError("Download permission has not been approved for this gallery.");
    }
  }
  const isVideo = String(asset.data()?.contentType ?? "").startsWith("video/");
  if (session.role === "client" && download) {
    const limit = event.downloadLimit;
    const count = event.downloadCount;
    if (limit > 0 && count >= limit) throw new ForbiddenError("Download limit reached.");
    await adminDb.runTransaction(async (transaction) => {
      const fresh = await transaction.get(adminDb.collection("events").doc(eventId));
      const nextCount = Number(fresh.data()?.downloadCount ?? 0);
      const max = Number(fresh.data()?.downloadLimit ?? 0);
      if (max > 0 && nextCount >= max) throw new ForbiddenError("Download limit reached.");
      transaction.update(fresh.ref, { downloadCount: nextCount + 1, updatedAt: Date.now() });
    });
    await adminDb.collection("events").doc(eventId).collection("downloadHistory").add({
      assetId,
      clientId: session.uid,
      type: "single",
      createdAt: Date.now(),
    });
    await logActivity({
      type: isVideo ? "video_downloaded" : "photo_downloaded",
      clientId: session.uid,
      eventId,
      actorUid: session.uid,
      actorRole: "client",
      metadata: { assetId },
    });
  }
  const filename = String(asset.data()?.originalFilename ?? "download").replace(/[^\w.\- ()]/g, "") || "download";
  if (r2IsDisabled()) {
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: objectKey }));
    } catch (error) {
      if (isMissingStorageObject(error)) throw new PlatformError(404, "Media was not found.");
      throw new PlatformError(503, "The photo file could not be opened.");
    }
    return { url: `http://127.0.0.1:0/${objectKey}`, contentType: String(asset.data()?.contentType ?? ""), filename };
  }
  const url = await getSignedUrl(
    r2Client,
    new GetObjectCommand({
      Bucket: getR2BucketName(),
      Key: objectKey,
      ResponseContentDisposition: download ? `attachment; filename="${filename}"` : "inline",
    }),
    { expiresIn: 600 },
  );
  return { url, contentType: String(asset.data()?.contentType ?? ""), filename };
}

export async function ensureClientGalleryEvent(request: Request, clientId: string) {
  await requireStaff(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const client = await adminDb.collection("clients").doc(clientId).get();
  if (!client.exists) throw new PlatformError(404, "Client was not found.");
  const name = String(client.data()?.name ?? "Gallery");
  const existing = (await listEvents())
    .filter((event) => event.clientId === clientId && event.status !== "cancelled" && !event.archived)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (existing) return { client: clientFrom(clientId, client.data() ?? {}), event: existing, created: false };
  const event = await createEvent(request, {
    clientId,
    name,
    type: "Gallery",
    date: todayKey(),
    status: "confirmed",
    selectionLimit: 50,
    selectionEnabled: true,
    downloadsEnabled: false,
    skipDefaultSubGallery: true,
  });
  const { scheduleGalleryNotification, notifyGalleryInvitation } = await import("./studio/gallery-event-notifications");
  scheduleGalleryNotification(async () => {
    await notifyGalleryInvitation({ clientId, eventId: event.id, isNewAccount: false });
  });
  return { client: clientFrom(clientId, client.data() ?? {}), event, created: true, invitationSent: true };
}

export async function createClientWithGallery(request: Request, body: unknown) {
  const created = await createClient(request, body);
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const rawExpiry = typeof record.galleryExpiryDate === "string" ? record.galleryExpiryDate.trim() : "";
  const event = await createEvent(request, {
    clientId: created.client.id,
    name: created.client.name,
    type: "Gallery",
    date: todayKey(),
    status: "confirmed",
    selectionLimit: 50,
    selectionEnabled: true,
    downloadsEnabled: false,
    skipDefaultSubGallery: true,
    ...(rawExpiry ? { galleryExpiryDate: rawExpiry } : {}),
  });
  const { scheduleGalleryNotification, notifyGalleryInvitation } = await import("./studio/gallery-event-notifications");
  scheduleGalleryNotification(async () => {
    await notifyGalleryInvitation({ clientId: created.client.id, eventId: event.id, isNewAccount: true });
  });
  return {
    client: created.client,
    event,
    temporaryPassword: created.temporaryPassword,
    invitationSent: true,
  };
}
