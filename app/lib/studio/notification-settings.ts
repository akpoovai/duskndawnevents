import "server-only";

import { adminDb } from "../firebase-admin";
import { PlatformError, requireOwner, requireStaff } from "../platform";

const DOC_PATH = { collection: "studioSettings", id: "notifications" } as const;

export type NotificationSettings = {
  adminEmail: string;
  adminWhatsApp: string;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  updatedAt: number;
  updatedBy: string | null;
};

function defaults(): NotificationSettings {
  return {
    adminEmail: process.env.STUDIO_NOTIFICATION_EMAIL?.trim() ?? "",
    adminWhatsApp: "",
    emailEnabled: true,
    whatsappEnabled: true,
    updatedAt: 0,
    updatedBy: null,
  };
}

function parse(data: FirebaseFirestore.DocumentData | undefined): NotificationSettings {
  const base = defaults();
  if (!data) return base;
  return {
    adminEmail: String(data.adminEmail ?? base.adminEmail).trim(),
    adminWhatsApp: String(data.adminWhatsApp ?? "").trim(),
    emailEnabled: data.emailEnabled !== false,
    whatsappEnabled: data.whatsappEnabled !== false,
    updatedAt: Number(data.updatedAt ?? 0),
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : null,
  };
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  const snap = await adminDb.collection(DOC_PATH.collection).doc(DOC_PATH.id).get();
  return parse(snap.data());
}

export async function getNotificationSettingsForStaff(request: Request) {
  await requireStaff(request);
  return getNotificationSettings();
}

export async function updateNotificationSettings(request: Request, body: unknown) {
  const owner = await requireOwner(request);
  if (!body || typeof body !== "object") throw new PlatformError(400, "Notification settings are required.");
  const record = body as Record<string, unknown>;
  const adminEmail = String(record.adminEmail ?? "").trim();
  const adminWhatsApp = String(record.adminWhatsApp ?? "").trim();
  if (adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new PlatformError(400, "Enter a valid admin email address.");
  }
  const emailEnabled = record.emailEnabled !== false;
  const whatsappEnabled = record.whatsappEnabled !== false;
  const now = Date.now();
  const payload = {
    adminEmail,
    adminWhatsApp,
    emailEnabled,
    whatsappEnabled,
    updatedAt: now,
    updatedBy: owner.uid,
  };
  await adminDb.collection(DOC_PATH.collection).doc(DOC_PATH.id).set(payload, { merge: true });
  return payload as NotificationSettings;
}
