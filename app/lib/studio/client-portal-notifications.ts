import "server-only";

import { adminDb } from "../firebase-admin";

export type ClientPortalNotification = {
  id: string;
  clientId: string;
  albumId: string;
  type:
    | "album_sent_for_review"
    | "page_revised"
    | "album_resubmitted"
    | "final_approval_recorded"
    | "production_status"
    | "album_ready"
    | "album_delivered";
  title: string;
  message: string;
  href: string;
  read: boolean;
  readAt: number | null;
  createdAt: number;
};

function rowFrom(id: string, data: FirebaseFirestore.DocumentData): ClientPortalNotification {
  return {
    id,
    clientId: String(data.clientId ?? ""),
    albumId: String(data.albumId ?? ""),
    type: data.type as ClientPortalNotification["type"],
    title: String(data.title ?? ""),
    message: String(data.message ?? ""),
    href: String(data.href ?? ""),
    read: data.read === true,
    readAt: typeof data.readAt === "number" ? data.readAt : null,
    createdAt: Number(data.createdAt ?? 0),
  };
}

export async function notifyClientPortal(input: {
  clientId: string;
  albumId: string;
  type: ClientPortalNotification["type"];
  title: string;
  message: string;
  href: string;
  dedupeKey?: string;
}) {
  if (input.dedupeKey) {
    const existing = await adminDb
      .collection("clientPortalNotifications")
      .where("clientId", "==", input.clientId)
      .where("dedupeKey", "==", input.dedupeKey)
      .limit(1)
      .get();
    if (!existing.empty) return;
  }
  await adminDb.collection("clientPortalNotifications").add({
    clientId: input.clientId,
    albumId: input.albumId,
    type: input.type,
    title: input.title,
    message: input.message.slice(0, 2000),
    href: input.href,
    dedupeKey: input.dedupeKey ?? null,
    read: false,
    readAt: null,
    createdAt: Date.now(),
  });
}

export async function listClientPortalNotifications(clientId: string, limit = 50) {
  const snapshot = await adminDb.collection("clientPortalNotifications").where("clientId", "==", clientId).get();
  return snapshot.docs
    .map((doc) => rowFrom(doc.id, doc.data()))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

export async function unreadClientPortalCount(clientId: string) {
  const snapshot = await adminDb
    .collection("clientPortalNotifications")
    .where("clientId", "==", clientId)
    .where("read", "==", false)
    .get();
  return snapshot.size;
}

export async function markClientNotificationRead(clientId: string, notificationId: string) {
  const ref = adminDb.collection("clientPortalNotifications").doc(notificationId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Notification not found.");
  if (String(snap.data()?.clientId ?? "") !== clientId) throw new Error("Forbidden.");
  const now = Date.now();
  await ref.update({ read: true, readAt: now });
  return rowFrom(notificationId, { ...snap.data(), read: true, readAt: now });
}

export async function markAllClientNotificationsRead(clientId: string) {
  const snapshot = await adminDb
    .collection("clientPortalNotifications")
    .where("clientId", "==", clientId)
    .where("read", "==", false)
    .get();
  const now = Date.now();
  await Promise.all(snapshot.docs.map((doc) => doc.ref.update({ read: true, readAt: now })));
  return snapshot.size;
}