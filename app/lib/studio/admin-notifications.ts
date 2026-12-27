import "server-only";

import { adminDb } from "../firebase-admin";

export type AdminNotification = {
  id: string;
  type: "reminder";
  reminderId: string;
  title: string;
  message: string;
  date: string;
  notifyAt: number;
  read: boolean;
  readAt: number | null;
  createdAt: number;
  href: string;
  dedupeKey: string | null;
};

function notificationFrom(id: string, data: FirebaseFirestore.DocumentData): AdminNotification {
  return {
    id,
    type: "reminder",
    reminderId: String(data.reminderId ?? ""),
    title: String(data.title ?? ""),
    message: String(data.message ?? ""),
    date: String(data.date ?? ""),
    notifyAt: Number(data.notifyAt ?? 0),
    read: data.read === true,
    readAt: typeof data.readAt === "number" ? data.readAt : null,
    createdAt: Number(data.createdAt ?? 0),
    href: typeof data.href === "string" ? data.href : "",
    dedupeKey: typeof data.dedupeKey === "string" ? data.dedupeKey : null,
  };
}

export async function notifySelectionCompleted(input: {
  eventId: string;
  clientId: string;
  clientName: string;
  eventName: string;
  brideName?: string;
  groomName?: string;
  completedAt: number;
  albumCount: number;
  selectedPhotoCount?: number;
  selectedVideoCount?: number;
  favouriteCount: number;
}) {
  const dedupeKey = `selection-complete:${input.eventId}:${input.completedAt}`;
  const existing = await adminDb
    .collection("adminNotifications")
    .where("dedupeKey", "==", dedupeKey)
    .limit(1)
    .get();
  if (!existing.empty) return;
  const couple = [input.brideName, input.groomName].filter(Boolean).join(" & ");
  const displayName = couple || input.clientName;
  const photoCount = Number(input.selectedPhotoCount ?? input.albumCount);
  const videoCount = Number(input.selectedVideoCount ?? 0);
  await adminDb.collection("adminNotifications").add({
    type: "reminder",
    reminderId: input.eventId,
    dedupeKey,
    title: "Selection submitted",
    message: `${displayName} finished selections for “${input.eventName}” · ${photoCount} photo${photoCount === 1 ? "" : "s"} · ${videoCount} video${videoCount === 1 ? "" : "s"} · ${input.favouriteCount} favourites · ${new Date(input.completedAt).toLocaleString()}`,
    date: "",
    notifyAt: input.completedAt,
    read: false,
    readAt: null,
    createdAt: Date.now(),
    href: `/admin/manage-clients/${input.clientId}/events/${input.eventId}`,
  });
}

export async function markSelectionCompletionNotificationRead(eventId: string, completedAt: number) {
  const dedupeKey = `selection-complete:${eventId}:${completedAt}`;
  const snapshot = await adminDb.collection("adminNotifications").where("dedupeKey", "==", dedupeKey).get();
  const now = Date.now();
  await Promise.all(
    snapshot.docs.map((doc) =>
      doc.ref.update({
        read: true,
        readAt: now,
      }),
    ),
  );
  return snapshot.size;
}

export async function processDueReminders() {
  const now = Date.now();
  const snapshot = await adminDb.collection("adminReminders").where("status", "==", "active").get();
  for (const doc of snapshot.docs) {
    const data = doc.data();
    const notifyAt = Number(data.notifyAt ?? 0);
    if (!notifyAt || notifyAt > now) continue;
    const existing = await adminDb
      .collection("adminNotifications")
      .where("reminderId", "==", doc.id)
      .where("notifyAt", "==", notifyAt)
      .limit(1)
      .get();
    if (!existing.empty) continue;
    const createdAt = Date.now();
    await adminDb.collection("adminNotifications").add({
      type: "reminder",
      reminderId: doc.id,
      title: String(data.title ?? "Reminder"),
      message: String(data.description ?? "").slice(0, 500),
      date: String(data.date ?? ""),
      notifyAt,
      read: false,
      readAt: null,
      createdAt,
    });
  }
}

export async function listAdminNotifications(limit = 40) {
  const snapshot = await adminDb.collection("adminNotifications").orderBy("createdAt", "desc").limit(limit).get();
  return snapshot.docs.map((doc) => notificationFrom(doc.id, doc.data()));
}

export async function unreadNotificationCount() {
  const snapshot = await adminDb.collection("adminNotifications").where("read", "==", false).get();
  return snapshot.size;
}

export async function markNotificationRead(notificationId: string) {
  const ref = adminDb.collection("adminNotifications").doc(notificationId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Notification not found.");
  const now = Date.now();
  await ref.update({ read: true, readAt: now });
  return notificationFrom(notificationId, { ...snap.data(), read: true, readAt: now });
}

export async function markAllNotificationsRead() {
  const snapshot = await adminDb.collection("adminNotifications").where("read", "==", false).get();
  const now = Date.now();
  await Promise.all(snapshot.docs.map((doc) => doc.ref.update({ read: true, readAt: now })));
  return { updated: snapshot.size };
}