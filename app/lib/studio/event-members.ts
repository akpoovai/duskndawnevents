import "server-only";

import { adminDb } from "../firebase-admin";
import { PlatformError, requireOwner } from "../platform";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function assertIds(eventId: string, uid: string) {
  if (!ID_PATTERN.test(eventId)) throw new PlatformError(404, "Event was not found.");
  if (!ID_PATTERN.test(uid)) throw new PlatformError(404, "Staff account was not found.");
}

type StaffAccount = {
  uid: string;
  name: string;
  email: string;
  role: "staff" | "owner";
};

type AssignedMember = StaffAccount & {
  membershipRole: "editor" | "owner";
};

function accountFrom(uid: string, data: Record<string, unknown> | undefined): StaffAccount | null {
  const role = data?.role;
  if ((role !== "staff" && role !== "owner") || data?.status !== "active") return null;
  return {
    uid,
    name: String(data.name ?? ""),
    email: String(data.email ?? ""),
    role,
  };
}

export async function listEventMembers(request: Request, eventId: string) {
  await requireOwner(request);
  if (!ID_PATTERN.test(eventId)) throw new PlatformError(404, "Event was not found.");
  const event = await adminDb.collection("events").doc(eventId).get();
  if (!event.exists) throw new PlatformError(404, "Event was not found.");

  const [memberSnap, staffSnap] = await Promise.all([
    adminDb.collection("events").doc(eventId).collection("members").get(),
    adminDb.collection("users").where("role", "==", "staff").get(),
  ]);

  const staffAccounts = staffSnap.docs
    .map((doc) => accountFrom(doc.id, doc.data() as Record<string, unknown>))
    .filter((account): account is StaffAccount => account !== null)
    .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));

  const assigned: AssignedMember[] = [];
  for (const doc of memberSnap.docs) {
    const membershipRole = doc.data()?.role;
    if (membershipRole !== "editor" && membershipRole !== "owner") continue;
    const userSnap = await adminDb.collection("users").doc(doc.id).get();
    const account = accountFrom(doc.id, userSnap.data() as Record<string, unknown> | undefined) ?? {
      uid: doc.id,
      name: "",
      email: "",
      role: "staff" as const,
    };
    assigned.push({ ...account, membershipRole });
  }
  assigned.sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));

  const assignedIds = new Set(assigned.map((member) => member.uid));
  return {
    eventId,
    assigned,
    available: staffAccounts.filter((account) => !assignedIds.has(account.uid)),
  };
}

export async function assignEventMember(request: Request, eventId: string, uid: string, body: unknown) {
  const owner = await requireOwner(request);
  assertIds(eventId, uid);
  const event = await adminDb.collection("events").doc(eventId).get();
  if (!event.exists) throw new PlatformError(404, "Event was not found.");
  const account = await adminDb.collection("users").doc(uid).get();
  const role = account.data()?.role;
  if (!account.exists || account.data()?.status !== "active" || (role !== "staff" && role !== "owner")) {
    throw new PlatformError(400, "Choose an active staff account.");
  }
  const membershipRole = body && typeof body === "object" ? (body as { role?: unknown }).role : undefined;
  if (membershipRole !== "editor" && membershipRole !== "owner") {
    throw new PlatformError(400, "Choose editor or owner access.");
  }
  const now = Date.now();
  const memberRef = adminDb.collection("events").doc(eventId).collection("members").doc(uid);
  const existing = await memberRef.get();
  await memberRef.set({
    role: membershipRole,
    assignedBy: owner.uid,
    updatedAt: now,
    createdAt: Number(existing.data()?.createdAt ?? now),
  });
  return { eventId, uid, role: membershipRole };
}

export async function removeEventMember(request: Request, eventId: string, uid: string) {
  await requireOwner(request);
  assertIds(eventId, uid);
  const event = await adminDb.collection("events").doc(eventId).get();
  if (!event.exists) throw new PlatformError(404, "Event was not found.");
  await adminDb.collection("events").doc(eventId).collection("members").doc(uid).delete();
  return { eventId, uid, removed: true };
}
