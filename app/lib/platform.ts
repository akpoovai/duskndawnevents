import "server-only";

import { randomBytes } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { FieldValue } from "firebase-admin/firestore";
import { ForbiddenError, InvalidEventIdError, requireAuthenticatedUser, UnauthorizedError } from "./auth-server";
import { adminAuth, adminDb } from "./firebase-admin";
import { r2BucketName, r2Client } from "./r2";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const ROLES = ["photographer", "videographer", "drone", "assistant", "other"] as const;
const STATUSES = ["pending", "confirmed", "completed", "cancelled"] as const;

export class PlatformError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PlatformError";
    this.status = status;
  }
}

export type BookingStatus = (typeof STATUSES)[number];

export type StudioEvent = {
  id: string;
  clientId: string;
  clientName: string;
  name: string;
  type: string;
  date: string;
  startTime: string;
  location: string;
  contactPhone: string;
  notes: string;
  status: BookingStatus;
  totalAmount: number;
  advancePayment: number;
  pendingBalance: number;
  team: { role: string; name: string }[];
  selectionLimit: number;
  selectionEnabled: boolean;
  downloadsEnabled: boolean;
  selectionsLocked: boolean;
  selectionCompletedAt: number | null;
  lastSubmittedAt: number | null;
  selectionDeadline: string;
  selectionCount: number;
  mediaCount: number;
  createdAt: number;
  updatedAt: number;
};

export type ClientProfile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  status: "active" | "inactive";
  createdAt: number;
  updatedAt: number;
};

type MediaItem = {
  assetId: string;
  eventId: string;
  filename: string;
  contentType: string;
  size: number;
  status: string;
  createdAt: number;
  selected: boolean;
};

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function platformErrorResponse(error: unknown) {
  if (
    error instanceof UnauthorizedError ||
    error instanceof ForbiddenError ||
    error instanceof InvalidEventIdError ||
    error instanceof PlatformError
  ) {
    return json({ error: error.message }, error.status);
  }
  return json({ error: "Request failed." }, 500);
}

export async function handlePlatform(work: () => Promise<unknown>) {
  try {
    return json(await work());
  } catch (error) {
    return platformErrorResponse(error);
  }
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new PlatformError(400, "Request details are required.");
  }
}

export async function currentSession(request: Request) {
  const user = await requireAuthenticatedUser(request);
  const snapshot = await adminDb.collection("users").doc(user.uid).get();
  const data = snapshot.data();
  if (!snapshot.exists || (data?.role !== "staff" && data?.role !== "client")) {
    throw new ForbiddenError("This account does not have portal access.");
  }
  if (data.status !== "active") throw new ForbiddenError("This account is inactive.");
  return {
    uid: user.uid,
    email: user.email ?? String(data.email ?? ""),
    role: data.role as "staff" | "client",
    name: String(data.name ?? ""),
    status: "active" as const,
  };
}

async function requireStaff(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "staff") throw new ForbiddenError("Active staff access is required.");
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
  if (typeof value !== "string" || !STATUSES.includes(value as BookingStatus)) {
    throw new PlatformError(400, "A valid booking status is required.");
  }
  return value as BookingStatus;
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

function eventFrom(id: string, data: FirebaseFirestore.DocumentData): StudioEvent {
  const totalAmount = Number(data.totalAmount ?? 0);
  const advancePayment = Number(data.advancePayment ?? 0);
  return {
    id,
    clientId: String(data.clientId ?? ""),
    clientName: String(data.clientName ?? ""),
    name: String(data.name ?? ""),
    type: String(data.type ?? ""),
    date: String(data.date ?? ""),
    startTime: String(data.startTime ?? ""),
    location: String(data.location ?? ""),
    contactPhone: String(data.contactPhone ?? ""),
    notes: String(data.notes ?? ""),
    status: STATUSES.includes(data.status) ? data.status : "pending",
    totalAmount,
    advancePayment,
    pendingBalance: Math.max(0, Math.round((totalAmount - advancePayment) * 100) / 100),
    team: Array.isArray(data.team) ? data.team : [],
    selectionLimit: Number(data.selectionLimit ?? 50),
    selectionEnabled: data.selectionEnabled !== false,
    downloadsEnabled: data.downloadsEnabled === true,
    selectionsLocked: data.selectionsLocked === true,
    selectionCompletedAt: typeof data.selectionCompletedAt === "number" ? data.selectionCompletedAt : null,
    lastSubmittedAt: typeof data.lastSubmittedAt === "number" ? data.lastSubmittedAt : null,
    selectionDeadline: String(data.selectionDeadline ?? ""),
    selectionCount: Number(data.selectionCount ?? 0),
    mediaCount: Number(data.mediaCount ?? 0),
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

function clientFrom(id: string, data: FirebaseFirestore.DocumentData): ClientProfile {
  return {
    id,
    name: String(data.name ?? ""),
    email: String(data.email ?? ""),
    phone: String(data.phone ?? ""),
    notes: String(data.notes ?? ""),
    status: data.status === "inactive" ? "inactive" : "active",
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
  };
}

async function listEvents() {
  const snapshot = await adminDb.collection("events").get();
  return snapshot.docs.map((doc) => eventFrom(doc.id, doc.data())).sort((a, b) => a.date.localeCompare(b.date) || b.createdAt - a.createdAt);
}

async function listClients() {
  const snapshot = await adminDb.collection("clients").get();
  return snapshot.docs.map((doc) => clientFrom(doc.id, doc.data())).sort((a, b) => b.createdAt - a.createdAt);
}

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function dashboard(request: Request) {
  await requireStaff(request);
  const [clients, events] = await Promise.all([listClients(), listEvents()]);
  const today = todayKey();
  const active = events.filter((event) => event.status !== "cancelled");
  return {
    totalClients: clients.length,
    totalEvents: events.length,
    upcoming: active.filter((event) => event.date >= today && event.status !== "completed").length,
    pending: events.filter((event) => event.status === "pending").length,
    confirmed: events.filter((event) => event.status === "confirmed").length,
    completed: events.filter((event) => event.status === "completed").length,
    cancelled: events.filter((event) => event.status === "cancelled").length,
    galleries: events.filter((event) => event.mediaCount > 0).length,
    selectionsComplete: events.filter((event) => event.selectionsLocked).length,
    pendingSelections: events.filter((event) => event.selectionEnabled && !event.selectionsLocked && event.mediaCount > 0).length,
    recentClients: clients.slice(0, 6),
    upcomingEvents: active.filter((event) => event.date >= today && event.status !== "completed").slice(0, 6),
  };
}

export async function getClients(request: Request, search: string) {
  await requireStaff(request);
  const needle = search.trim().toLowerCase();
  const clients = await listClients();
  if (!needle) return clients;
  return clients.filter((client) => `${client.name} ${client.email} ${client.phone}`.toLowerCase().includes(needle));
}

export async function createClient(request: Request, body: unknown) {
  await requireStaff(request);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Client details are required.");
  const record = body as Record<string, unknown>;
  const name = text(record.name, "Client name");
  const email = text(record.email, "Email", 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PlatformError(400, "A valid email is required.");
  const phone = optionalText(record.phone, 40);
  const notes = optionalText(record.notes);
  const password = randomBytes(9).toString("base64url");
  let uid = "";
  try {
    const created = await adminAuth.createUser({ email, password, displayName: name });
    uid = created.uid;
    const now = Date.now();
    const profile = { name, email, phone, notes, status: "active", createdAt: now, updatedAt: now };
    await adminDb.collection("users").doc(uid).set({ role: "client", status: "active", name, email, createdAt: now });
    await adminDb.collection("clients").doc(uid).set(profile);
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
  return { client: clientFrom(clientId, snapshot.data() ?? {}), events };
}

export async function updateClient(request: Request, clientId: string, body: unknown) {
  await requireStaff(request);
  if (!ID_PATTERN.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const snapshot = await adminDb.collection("clients").doc(clientId).get();
  if (!snapshot.exists) throw new PlatformError(404, "Client was not found.");
  if (!body || typeof body !== "object") throw new PlatformError(400, "Client details are required.");
  const record = body as Record<string, unknown>;
  const current = clientFrom(clientId, snapshot.data() ?? {});
  const name = text(record.name ?? current.name, "Client name");
  const email = text(record.email ?? current.email, "Email").toLowerCase();
  const phone = optionalText(record.phone ?? current.phone, 40);
  const notes = optionalText(record.notes ?? current.notes);
  const status = record.status === "inactive" ? "inactive" : "active";
  try {
    await adminAuth.updateUser(clientId, { email, displayName: name, disabled: status === "inactive" });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "auth/email-already-exists") throw new PlatformError(409, "A client with this email already exists.");
    throw new PlatformError(400, "The client account could not be updated.");
  }
  const updatedAt = Date.now();
  await adminDb.collection("clients").doc(clientId).update({ name, email, phone, notes, status, updatedAt });
  await adminDb.collection("users").doc(clientId).set({ role: "client", status, name, email }, { merge: true });
  if (name !== current.name) {
    const events = await adminDb.collection("events").where("clientId", "==", clientId).get();
    await Promise.all(events.docs.map((doc) => doc.ref.update({ clientName: name, updatedAt })));
  }
  return clientFrom(clientId, { ...current, name, email, phone, notes, status, updatedAt });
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
    name: text(record.name ?? current?.name, "Event name"),
    type: text(record.type ?? current?.type, "Event type"),
    date: dateValue(record.date ?? current?.date),
    startTime: timeValue(record.startTime ?? current?.startTime ?? ""),
    location: optionalText(record.location ?? current?.location, 240),
    contactPhone: optionalText(record.contactPhone ?? current?.contactPhone, 40),
    notes: optionalText(record.notes ?? current?.notes),
    status: statusValue(record.status ?? current?.status ?? "pending"),
    totalAmount,
    advancePayment,
    pendingBalance: Math.round((totalAmount - advancePayment) * 100) / 100,
    team: teamValue(record.team ?? current?.team ?? []),
    selectionLimit,
    selectionEnabled: flag(record.selectionEnabled, current?.selectionEnabled ?? true),
    downloadsEnabled: flag(record.downloadsEnabled, current?.downloadsEnabled ?? false),
    selectionsLocked: flag(record.selectionsLocked, current?.selectionsLocked ?? false),
    selectionDeadline: record.selectionDeadline === "" || record.selectionDeadline === undefined ? current?.selectionDeadline ?? "" : dateValue(record.selectionDeadline),
  };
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
  const record = {
    ...input,
    clientName: String(client.data()?.name ?? ""),
    selectionCompletedAt: null,
    lastSubmittedAt: null,
    selectionCount: 0,
    mediaCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await adminDb.collection("events").doc(id).set(record);
  await ensureStaffMember(id, staff.uid);
  return eventFrom(id, record);
}

async function ownedEvent(request: Request, eventId: string) {
  const staff = await requireStaff(request);
  if (!ID_PATTERN.test(eventId)) throw new PlatformError(404, "Event was not found.");
  const snapshot = await adminDb.collection("events").doc(eventId).get();
  if (!snapshot.exists) throw new PlatformError(404, "Event was not found.");
  await ensureStaffMember(eventId, staff.uid);
  return { staff, event: eventFrom(eventId, snapshot.data() ?? {}) };
}

export async function getEvent(request: Request, eventId: string) {
  const { event } = await ownedEvent(request, eventId);
  const [media, selections] = await Promise.all([eventMedia(eventId), selectedIds(eventId)]);
  return { event, media: media.map((item) => ({ ...item, selected: selections.has(item.assetId) })), selections: [...selections] };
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
  return eventFrom(eventId, { ...event, ...patch });
}

export async function deleteEvent(request: Request, eventId: string) {
  await ownedEvent(request, eventId);
  const assets = await adminDb.collection("events").doc(eventId).collection("assets").get();
  await Promise.all(
    assets.docs.map(async (doc) => {
      const key = doc.data().key;
      const uploadId = doc.data().uploadId;
      if (typeof key === "string") {
        if (typeof uploadId === "string" && uploadId && doc.data().status !== "completed") {
          await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: key })).catch(() => undefined);
        }
        await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: key })).catch(() => undefined);
      }
      await adminDb.collection("uploadAssets").doc(doc.id).delete().catch(() => undefined);
    }),
  );
  for (const name of ["assets", "selections", "members", "uploadIdempotency"]) {
    const docs = await adminDb.collection("events").doc(eventId).collection(name).listDocuments();
    await Promise.all(docs.map((doc) => doc.delete()));
  }
  await adminDb.collection("events").doc(eventId).delete();
  return { deleted: true };
}

export async function unlockSelection(request: Request, eventId: string) {
  await ownedEvent(request, eventId);
  const updatedAt = Date.now();
  await adminDb.collection("events").doc(eventId).update({ selectionsLocked: false, selectionCompletedAt: null, updatedAt });
  return { selectionsLocked: false };
}

async function eventMedia(eventId: string): Promise<MediaItem[]> {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("assets").get();
  return snapshot.docs
    .map((doc) => ({
      assetId: doc.id,
      eventId,
      filename: String(doc.data().originalFilename ?? "upload"),
      contentType: String(doc.data().contentType ?? ""),
      size: Number(doc.data().size ?? 0),
      status: String(doc.data().status ?? ""),
      createdAt: Number(doc.data().createdAt ?? 0),
      selected: false,
    }))
    .filter((item) => item.status === "completed")
    .sort((a, b) => b.createdAt - a.createdAt);
}

async function selectedIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("selections").get();
  return new Set(snapshot.docs.map((doc) => doc.id));
}

export async function deleteMedia(request: Request, eventId: string, assetId: string) {
  await ownedEvent(request, eventId);
  if (!ID_PATTERN.test(assetId)) throw new PlatformError(404, "Media was not found.");
  const ref = adminDb.collection("events").doc(eventId).collection("assets").doc(assetId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new PlatformError(404, "Media was not found.");
  const key = snapshot.data()?.key;
  if (typeof key === "string") {
    await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: key })).catch(() => undefined);
  }
  const selection = await adminDb.collection("events").doc(eventId).collection("selections").doc(assetId).get();
  await ref.delete();
  await adminDb.collection("uploadAssets").doc(assetId).delete().catch(() => undefined);
  if (selection.exists) await selection.ref.delete();
  await adminDb.collection("events").doc(eventId).update({
    mediaCount: FieldValue.increment(snapshot.data()?.status === "completed" ? -1 : 0),
    selectionCount: FieldValue.increment(selection.exists ? -1 : 0),
    updatedAt: Date.now(),
  });
  return { deleted: true };
}

async function clientEvent(request: Request, eventId: string) {
  const session = await requireClient(request);
  if (!ID_PATTERN.test(eventId)) throw new PlatformError(404, "Event was not found.");
  const snapshot = await adminDb.collection("events").doc(eventId).get();
  if (!snapshot.exists) throw new PlatformError(404, "Event was not found.");
  const event = eventFrom(eventId, snapshot.data() ?? {});
  if (event.clientId !== session.uid) throw new PlatformError(404, "Event was not found.");
  return { session, event };
}

export async function clientHome(request: Request) {
  const session = await requireClient(request);
  const events = (await listEvents()).filter((event) => event.clientId === session.uid && event.status !== "cancelled");
  const today = todayKey();
  return {
    name: session.name,
    upcoming: events.filter((event) => event.date >= today && event.status !== "completed"),
    completed: events.filter((event) => event.status === "completed" || event.date < today),
  };
}

export async function clientGallery(request: Request, eventId: string) {
  const { event } = await clientEvent(request, eventId);
  const [media, selections] = await Promise.all([eventMedia(eventId), selectedIds(eventId)]);
  return {
    event,
    media: media.map((item) => ({ ...item, selected: selections.has(item.assetId) })),
    selectedCount: selections.size,
    remaining: Math.max(0, event.selectionLimit - selections.size),
  };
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
  if (!asset.exists || asset.data()?.status !== "completed" || !String(asset.data()?.contentType ?? "").startsWith("image/")) {
    throw new PlatformError(404, "Photo was not found.");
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

export async function completeSelection(request: Request, eventId: string) {
  const { session } = await clientEvent(request, eventId);
  const now = Date.now();
  await adminDb.runTransaction(async (transaction) => {
    const ref = adminDb.collection("events").doc(eventId);
    const fresh = await transaction.get(ref);
    if (!fresh.exists || fresh.data()?.clientId !== session.uid) throw new PlatformError(404, "Event was not found.");
    if (fresh.data()?.selectionEnabled === false) throw new ForbiddenError("Selection is not open for this event.");
    if (fresh.data()?.selectionsLocked === true) throw new ForbiddenError("This selection has already been submitted.");
    transaction.update(ref, { selectionsLocked: true, selectionCompletedAt: now, lastSubmittedAt: now, updatedAt: now });
  });
  return { selectionsLocked: true, selectionCompletedAt: now };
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
  if (session.role === "client" && download && !event.downloadsEnabled) {
    throw new ForbiddenError("Downloads are not enabled for this event.");
  }
  const asset = await adminDb.collection("events").doc(eventId).collection("assets").doc(assetId).get();
  const key = asset.data()?.key;
  if (!asset.exists || asset.data()?.status !== "completed" || typeof key !== "string") {
    throw new PlatformError(404, "Media was not found.");
  }
  const filename = String(asset.data()?.originalFilename ?? "download").replace(/[^\w.\- ()]/g, "") || "download";
  const url = await getSignedUrl(
    r2Client,
    new GetObjectCommand({
      Bucket: r2BucketName,
      Key: key,
      ResponseContentDisposition: download ? `attachment; filename="${filename}"` : "inline",
    }),
    { expiresIn: 600 },
  );
  return { url, contentType: String(asset.data()?.contentType ?? ""), filename };
}
