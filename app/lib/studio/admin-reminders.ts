import "server-only";

import { adminDb } from "../firebase-admin";

export type ReminderNotifyMode = "on_schedule" | "start_of_day";
export type ReminderStatus = "active" | "completed";

export type AdminReminder = {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  notifyMode: ReminderNotifyMode;
  notifyAt: number;
  status: ReminderStatus;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function reminderFrom(id: string, data: FirebaseFirestore.DocumentData): AdminReminder {
  return {
    id,
    title: String(data.title ?? ""),
    description: String(data.description ?? ""),
    date: String(data.date ?? ""),
    time: String(data.time ?? ""),
    notifyMode: data.notifyMode === "start_of_day" ? "start_of_day" : "on_schedule",
    notifyAt: Number(data.notifyAt ?? 0),
    status: data.status === "completed" ? "completed" : "active",
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
    completedAt: typeof data.completedAt === "number" ? data.completedAt : null,
  };
}

export function computeNotifyAt(date: string, time: string, mode: ReminderNotifyMode) {
  if (!DATE_PATTERN.test(date)) throw new Error("A valid date is required.");
  if (mode === "start_of_day") {
    return new Date(`${date}T00:00:00+05:30`).getTime();
  }
  const slot = TIME_PATTERN.test(time) ? time : "09:00";
  return new Date(`${date}T${slot}:00+05:30`).getTime();
}

export async function listAdminReminders(monthPrefix?: string) {
  const snapshot = await adminDb.collection("adminReminders").get();
  let rows = snapshot.docs.map((doc) => reminderFrom(doc.id, doc.data()));
  if (monthPrefix) {
    rows = rows.filter((row) => row.date.startsWith(monthPrefix));
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.notifyAt - b.notifyAt);
}

export async function getAdminReminder(reminderId: string) {
  const snap = await adminDb.collection("adminReminders").doc(reminderId).get();
  if (!snap.exists) throw new Error("Reminder not found.");
  return reminderFrom(reminderId, snap.data() ?? {});
}

export async function createAdminReminder(body: Record<string, unknown>) {
  const title = String(body.title ?? "").trim().slice(0, 180);
  if (!title) throw new Error("Reminder title is required.");
  const date = String(body.date ?? "").trim();
  const time = String(body.time ?? "").trim();
  const notifyMode = body.notifyMode === "start_of_day" ? "start_of_day" : "on_schedule";
  const description = String(body.description ?? "").trim().slice(0, 4000);
  const notifyAt = computeNotifyAt(date, time, notifyMode);
  const now = Date.now();
  const id = crypto.randomUUID();
  const record = {
    title,
    description,
    date,
    time: TIME_PATTERN.test(time) ? time : "",
    notifyMode,
    notifyAt,
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  await adminDb.collection("adminReminders").doc(id).set(record);
  return reminderFrom(id, record);
}

export async function updateAdminReminder(reminderId: string, body: Record<string, unknown>) {
  const ref = adminDb.collection("adminReminders").doc(reminderId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Reminder not found.");
  const current = reminderFrom(reminderId, snap.data() ?? {});
  const title = body.title !== undefined ? String(body.title).trim().slice(0, 180) : current.title;
  if (!title) throw new Error("Reminder title is required.");
  const date = body.date !== undefined ? String(body.date).trim() : current.date;
  const time = body.time !== undefined ? String(body.time).trim() : current.time;
  const notifyMode =
    body.notifyMode === "start_of_day" || body.notifyMode === "on_schedule"
      ? body.notifyMode
      : current.notifyMode;
  const description = body.description !== undefined ? String(body.description).trim().slice(0, 4000) : current.description;
  const status: ReminderStatus =
    body.status === "completed" ? "completed" : body.status === "active" ? "active" : current.status;
  const notifyAt = computeNotifyAt(date, time, notifyMode);
  const now = Date.now();
  await ref.update({
    title,
    description,
    date,
    time: TIME_PATTERN.test(time) ? time : "",
    notifyMode,
    notifyAt,
    status,
    updatedAt: now,
    completedAt: status === "completed" ? current.completedAt ?? now : status === "active" ? null : current.completedAt,
  });
  const updated = await ref.get();
  return reminderFrom(reminderId, updated.data() ?? {});
}

export async function deleteAdminReminder(reminderId: string) {
  const ref = adminDb.collection("adminReminders").doc(reminderId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Reminder not found.");
  await ref.delete();
  const notes = await adminDb.collection("adminNotifications").where("reminderId", "==", reminderId).get();
  await Promise.all(notes.docs.map((doc) => doc.ref.delete()));
  return { deleted: true };
}