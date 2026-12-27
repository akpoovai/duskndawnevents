import "server-only";

import { adminAuth, adminDb } from "../firebase-admin";
import { clientFrom, eventFrom, PlatformError, requireStaff, type ClientProfile } from "../platform";
import { adminManageGalleryUrl, clientEventUrl, clientLoginUrl } from "./public-origin";
import { getNotificationSettings, type NotificationSettings } from "./notification-settings";
import { sendEmailNotification, sendWhatsAppNotification, type NotificationPayload } from "./notifications";
import { emailShell, escapeHtml, NOTIFICATION_BRAND } from "./notification-templates";

export type GalleryNotificationKind =
  | "gallery_invitation"
  | "gallery_created_existing_client"
  | "photos_uploaded"
  | "gallery_ready"
  | "selection_submitted"
  | "download_requested";

function dispatchDocId(dedupeKey: string) {
  return dedupeKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 1200);
}

async function tryClaimDispatch(dedupeKey: string, metadata: Record<string, unknown>) {
  const ref = adminDb.collection("notificationDispatches").doc(dispatchDocId(dedupeKey));
  return adminDb.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    if (snap.exists) return false;
    transaction.set(ref, { dedupeKey, ...metadata, createdAt: Date.now() });
    return true;
  });
}

async function logDispatchAttempt(
  dedupeKey: string,
  kind: GalleryNotificationKind,
  channel: "email" | "whatsapp",
  recipient: string,
  sent: boolean,
  error?: string,
) {
  await adminDb.collection("notificationDispatchLogs").add({
    dedupeKey,
    kind,
    channel,
    recipient,
    sent,
    error: error ?? null,
    createdAt: Date.now(),
  });
}

async function deliverChannel(
  settings: NotificationSettings,
  channel: "email" | "whatsapp",
  payload: NotificationPayload,
  dedupeKey: string,
  kind: GalleryNotificationKind,
) {
  if (channel === "email" && !settings.emailEnabled) return;
  if (channel === "whatsapp" && !settings.whatsappEnabled) return;
  if (!payload.to.trim()) return;

  const run =
    channel === "email"
      ? () => sendEmailNotification(payload)
      : () => sendWhatsAppNotification(payload);

  try {
    const result = await run();
    await logDispatchAttempt(dedupeKey, kind, channel, payload.to, result.sent, result.error);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delivery failed.";
    await logDispatchAttempt(dedupeKey, kind, channel, payload.to, false, message);
  }
}

function clientWhatsAppNumber(client: ClientProfile) {
  const candidates = [client.phone, client.bridePhone, client.groomPhone].map((value) => value.trim()).filter(Boolean);
  return candidates[0] ?? "";
}

function expiryLine(expiry: string) {
  const trimmed = expiry.trim();
  if (!trimmed) return "";
  return `<p><strong>Gallery access until:</strong> ${escapeHtml(trimmed)}</p>`;
}

function expiryLineText(expiry: string) {
  const trimmed = expiry.trim();
  if (!trimmed) return "";
  return `Gallery access until ${trimmed}.`;
}

async function loadEvent(eventId: string) {
  const snap = await adminDb.collection("events").doc(eventId).get();
  if (!snap.exists) throw new PlatformError(404, "Event was not found.");
  return eventFrom(eventId, snap.data() ?? {});
}

async function loadClient(clientId: string) {
  const snap = await adminDb.collection("clients").doc(clientId).get();
  if (!snap.exists) throw new PlatformError(404, "Client was not found.");
  return clientFrom(clientId, snap.data() ?? {});
}

async function sendToAdmin(
  settings: NotificationSettings,
  dedupeKey: string,
  kind: GalleryNotificationKind,
  subject: string,
  html: string,
  whatsappText: string,
  clientId?: string,
  eventId?: string,
) {
  const adminEmail = settings.adminEmail.trim();
  const adminWhatsApp = settings.adminWhatsApp.trim();
  await Promise.all([
    deliverChannel(settings, "email", { channel: "email", to: adminEmail, subject, body: html, clientId, eventId, template: kind }, `${dedupeKey}:admin:email`, kind),
    deliverChannel(
      settings,
      "whatsapp",
      { channel: "whatsapp", to: adminWhatsApp, body: whatsappText, clientId, eventId, template: kind },
      `${dedupeKey}:admin:whatsapp`,
      kind,
    ),
  ]);
}

async function sendToClient(
  settings: NotificationSettings,
  dedupeKey: string,
  kind: GalleryNotificationKind,
  client: ClientProfile,
  eventId: string | undefined,
  subject: string,
  html: string,
  whatsappText: string,
) {
  const email = client.email.trim();
  const whatsapp = clientWhatsAppNumber(client);
  await Promise.all([
    deliverChannel(settings, "email", { channel: "email", to: email, subject, body: html, clientId: client.id, eventId, template: kind }, `${dedupeKey}:client:email`, kind),
    deliverChannel(
      settings,
      "whatsapp",
      { channel: "whatsapp", to: whatsapp, body: whatsappText, clientId: client.id, eventId, template: kind },
      `${dedupeKey}:client:whatsapp`,
      kind,
    ),
  ]);
}

export async function createClientPasswordSetupLink(email: string) {
  return adminAuth.generatePasswordResetLink(email, {
    url: clientLoginUrl(),
    handleCodeInApp: false,
  });
}

/** Fire-and-forget wrapper — never throws to callers. */
export function scheduleGalleryNotification(work: () => Promise<void>) {
  void work().catch((error) => {
    console.error("[gallery-event-notifications]", error);
  });
}

export async function notifyGalleryInvitation(input: {
  clientId: string;
  eventId: string;
  isNewAccount: boolean;
}) {
  const dedupeKey = `gallery-invitation:${input.clientId}:${input.eventId}`;
  if (!(await tryClaimDispatch(dedupeKey, { kind: "gallery_invitation", clientId: input.clientId, eventId: input.eventId }))) {
    return { skipped: true as const };
  }

  const [settings, client, event] = await Promise.all([
    getNotificationSettings(),
    loadClient(input.clientId),
    loadEvent(input.eventId),
  ]);

  const loginUrl = clientLoginUrl();
  const galleryUrl = clientEventUrl(input.eventId);
  let passwordSetupUrl = "";
  if (input.isNewAccount) {
    passwordSetupUrl = await createClientPasswordSetupLink(client.email);
  }

  const subject = `Welcome to your ${NOTIFICATION_BRAND} gallery`;
  const clientHtml = emailShell(
    "Your photography gallery is ready",
    `Hello ${client.name},`,
    `
      <p>We have created your private client portal for <strong>${escapeHtml(event.name)}</strong>.</p>
      <p><strong>Sign-in email:</strong> ${escapeHtml(client.email)}</p>
      <p><strong>Client gallery ID:</strong> ${escapeHtml(client.bookingId || client.id.slice(0, 8).toUpperCase())}</p>
      ${input.isNewAccount ? `<p><a href="${escapeHtml(passwordSetupUrl)}" style="color:#6b4423;">Set your secure password</a> (time-limited link)</p>` : `<p>Sign in with the email and password you already use for ${NOTIFICATION_BRAND}.</p>`}
      <p><a href="${escapeHtml(loginUrl)}" style="color:#6b4423;">Client portal login</a> · <a href="${escapeHtml(galleryUrl)}" style="color:#6b4423;">Open your gallery</a></p>
      ${expiryLine(event.galleryExpiryDate)}
      <p>When you are ready, browse your photographs and shortlist album favourites from the client portal.</p>
    `,
  );

  const clientWa = [
    `Hello ${client.name},`,
    `Your ${NOTIFICATION_BRAND} gallery "${event.name}" is ready.`,
    input.isNewAccount
      ? `Set your password: ${passwordSetupUrl}`
      : `Sign in: ${loginUrl}`,
    `Gallery: ${galleryUrl}`,
    expiryLineText(event.galleryExpiryDate),
  ]
    .filter(Boolean)
    .join("\n");

  await sendToClient(settings, dedupeKey, "gallery_invitation", client, input.eventId, subject, clientHtml, clientWa);
  return { skipped: false as const };
}

export async function notifyPhotosUploaded(request: Request, eventId: string) {
  await requireStaff(request);
  const event = await loadEvent(eventId);
  if (event.mediaCount < 1) throw new PlatformError(400, "Upload at least one photo before notifying the client.");

  const dedupeKey = `photos-uploaded:${eventId}:${event.mediaCount}`;
  if (!(await tryClaimDispatch(dedupeKey, { kind: "photos_uploaded", eventId, mediaCount: event.mediaCount }))) {
    return { notified: false, reason: "already_sent_for_this_upload_count" as const };
  }

  const [settings, client] = await Promise.all([getNotificationSettings(), loadClient(event.clientId)]);
  const galleryUrl = clientEventUrl(eventId);
  const adminUrl = adminManageGalleryUrl(event.clientId, eventId);

  const clientSubject = `New photos in your ${event.name} gallery`;
  const clientHtml = emailShell(
    "New photographs uploaded",
    `Hello ${client.name},`,
    `
      <p>New photographs have been added to <strong>${escapeHtml(event.name)}</strong>.</p>
      <p><a href="${escapeHtml(galleryUrl)}" style="color:#6b4423;">View your gallery</a></p>
      ${expiryLine(event.galleryExpiryDate)}
    `,
  );
  const clientWa = `Hello ${client.name}, new photos are in your gallery "${event.name}". ${galleryUrl} ${expiryLineText(event.galleryExpiryDate)}`.trim();

  const adminSubject = `Photos uploaded — ${event.name}`;
  const adminHtml = emailShell(
    "Gallery upload confirmed",
    "Hello team,",
    `
      <p>Photographs were uploaded for <strong>${escapeHtml(client.name)}</strong>.</p>
      <p><strong>Client email:</strong> ${escapeHtml(client.email)}<br/>
      <strong>Client WhatsApp:</strong> ${escapeHtml(clientWhatsAppNumber(client) || "—")}</p>
      <p><strong>Gallery:</strong> ${escapeHtml(event.name)}<br/>
      <strong>Uploaded photos (total):</strong> ${event.mediaCount}</p>
      <p><a href="${escapeHtml(adminUrl)}" style="color:#6b4423;">Open gallery in Admin Panel</a></p>
    `,
  );
  const adminWa = `Photos uploaded for ${client.name} (${client.email}). Gallery: ${event.name}. Count: ${event.mediaCount}. Admin: ${adminUrl}`;

  await Promise.all([
    sendToClient(settings, dedupeKey, "photos_uploaded", client, eventId, clientSubject, clientHtml, clientWa),
    sendToAdmin(settings, dedupeKey, "photos_uploaded", adminSubject, adminHtml, adminWa, client.id, eventId),
  ]);

  await adminDb.collection("events").doc(eventId).update({
    photosUploadNotifiedMediaCount: event.mediaCount,
    photosUploadNotifiedAt: Date.now(),
    updatedAt: Date.now(),
  });

  return { notified: true as const };
}

export async function markGalleryReadyAndNotify(request: Request, clientId: string, eventId: string) {
  await requireStaff(request);
  if (!(await adminDb.collection("events").doc(eventId).get()).exists) {
    throw new PlatformError(404, "Event was not found.");
  }
  const event = await loadEvent(eventId);
  if (event.clientId !== clientId) throw new PlatformError(404, "Event was not found.");
  if (event.galleryReadyAt) throw new PlatformError(409, "This gallery has already been marked ready.");
  if (event.mediaCount < 1) throw new PlatformError(400, "Add photographs before marking the gallery ready.");

  const now = Date.now();
  await adminDb.collection("events").doc(eventId).update({
    galleryReadyAt: now,
    status: "client_selection",
    updatedAt: now,
  });

  const refreshed = await loadEvent(eventId);
  const dedupeKey = `gallery-ready:${eventId}`;
  if (!(await tryClaimDispatch(dedupeKey, { kind: "gallery_ready", eventId, clientId }))) {
    return { galleryReadyAt: now, notified: false };
  }

  const [settings, client] = await Promise.all([getNotificationSettings(), loadClient(clientId)]);
  const galleryUrl = clientEventUrl(eventId);
  const adminUrl = adminManageGalleryUrl(clientId, eventId);

  const clientSubject = `Your gallery ${refreshed.name} is ready`;
  const clientHtml = emailShell(
    "Your photography gallery is ready",
    `Hello ${client.name},`,
    `
      <p>Your gallery <strong>${escapeHtml(refreshed.name)}</strong> is ready to view.</p>
      <p>Sign in, browse every photograph, and select your album favourites. When you are finished, use <strong>Complete selection</strong> in the portal.</p>
      <p><a href="${escapeHtml(galleryUrl)}" style="color:#6b4423;">Open your gallery</a></p>
      ${expiryLine(refreshed.galleryExpiryDate)}
    `,
  );
  const clientWa = `Hello ${client.name}, your gallery "${refreshed.name}" is ready. View: ${galleryUrl}. ${expiryLineText(refreshed.galleryExpiryDate)}`;

  const adminSubject = `Gallery marked ready — ${refreshed.name}`;
  const adminHtml = emailShell(
    "Gallery ready for client",
    "Hello team,",
    `
      <p><strong>${escapeHtml(refreshed.name)}</strong> was marked ready for <strong>${escapeHtml(client.name)}</strong>.</p>
      <p><strong>Email:</strong> ${escapeHtml(client.email)} · <strong>WhatsApp:</strong> ${escapeHtml(clientWhatsAppNumber(client) || "—")}</p>
      <p><a href="${escapeHtml(adminUrl)}" style="color:#6b4423;">Admin gallery</a></p>
    `,
  );
  const adminWa = `Gallery ready: ${refreshed.name} for ${client.name}. ${adminUrl}`;

  await Promise.all([
    sendToClient(settings, dedupeKey, "gallery_ready", client, eventId, clientSubject, clientHtml, clientWa),
    sendToAdmin(settings, dedupeKey, "gallery_ready", adminSubject, adminHtml, adminWa, clientId, eventId),
  ]);

  return { galleryReadyAt: now, notified: true };
}

export async function notifySelectionSubmittedEmailWhatsApp(input: {
  clientId: string;
  eventId: string;
  clientName: string;
  eventName: string;
  selectedCount: number;
  completedAt: number;
}) {
  const dedupeKey = `selection-submitted:${input.eventId}:${input.completedAt}`;
  if (!(await tryClaimDispatch(dedupeKey, { kind: "selection_submitted", ...input }))) return;

  const [settings, client, event] = await Promise.all([
    getNotificationSettings(),
    loadClient(input.clientId),
    loadEvent(input.eventId),
  ]);
  const submittedAt = new Date(input.completedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const adminUrl = adminManageGalleryUrl(input.clientId, input.eventId, "selections");
  const galleryUrl = clientEventUrl(input.eventId);

  const adminSubject = `Album selection submitted — ${input.eventName}`;
  const adminHtml = emailShell(
    "Client completed album selection",
    "Hello team,",
    `
      <p><strong>${escapeHtml(input.clientName)}</strong> submitted their album selection for <strong>${escapeHtml(input.eventName)}</strong>.</p>
      <p><strong>Photos selected:</strong> ${input.selectedCount}<br/>
      <strong>Submitted:</strong> ${escapeHtml(submittedAt)}</p>
      <p><strong>Email:</strong> ${escapeHtml(client.email)} · <strong>WhatsApp:</strong> ${escapeHtml(clientWhatsAppNumber(client) || "—")}</p>
      <p><a href="${escapeHtml(adminUrl)}" style="color:#6b4423;">Review selected photos</a></p>
    `,
  );
  const adminWa = `Selection submitted: ${input.clientName} · ${input.eventName} · ${input.selectedCount} photos · ${adminUrl}`;

  const clientSubject = `Album selection received — ${input.eventName}`;
  const clientHtml = emailShell(
    "Selection submitted",
    `Hello ${client.name},`,
    `
      <p>Thank you — we received your album selection for <strong>${escapeHtml(input.eventName)}</strong> on ${escapeHtml(submittedAt)}.</p>
      <p>Our team will review your picks and continue album design. You can still view your gallery at any time.</p>
      <p><a href="${escapeHtml(galleryUrl)}" style="color:#6b4423;">View gallery</a></p>
    `,
  );
  const clientWa = `Thank you ${client.name}. Your album selection for "${input.eventName}" was received on ${submittedAt}.`;

  await Promise.all([
    sendToAdmin(settings, dedupeKey, "selection_submitted", adminSubject, adminHtml, adminWa, input.clientId, input.eventId),
    sendToClient(settings, dedupeKey, "selection_submitted", client, input.eventId, clientSubject, clientHtml, clientWa),
  ]);
}

export async function notifyDownloadRequestedEmailWhatsApp(input: {
  clientId: string;
  eventId: string;
  requestedAt: number;
}) {
  const dedupeKey = `download-requested:${input.eventId}:${input.requestedAt}`;
  if (!(await tryClaimDispatch(dedupeKey, { kind: "download_requested", ...input }))) return;

  const [settings, client, event] = await Promise.all([
    getNotificationSettings(),
    loadClient(input.clientId),
    loadEvent(input.eventId),
  ]);
  const requestedLabel = new Date(input.requestedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const adminUrl = adminManageGalleryUrl(input.clientId, input.eventId);
  const galleryUrl = clientEventUrl(input.eventId);

  const adminSubject = `Download request — ${event.name}`;
  const adminHtml = emailShell(
    "Client download request",
    "Hello team,",
    `
      <p><strong>${escapeHtml(client.name)}</strong> requested download permission for <strong>${escapeHtml(event.name)}</strong>.</p>
      <p><strong>Requested:</strong> ${escapeHtml(requestedLabel)}</p>
      <p><strong>Email:</strong> ${escapeHtml(client.email)} · <strong>WhatsApp:</strong> ${escapeHtml(clientWhatsAppNumber(client) || "—")}</p>
      <p><a href="${escapeHtml(adminUrl)}" style="color:#6b4423;">Review in Admin Panel</a></p>
    `,
  );
  const adminWa = `Download request from ${client.name} for "${event.name}" at ${requestedLabel}. ${adminUrl}`;

  const clientSubject = `Download request received — ${event.name}`;
  const clientHtml = emailShell(
    "We received your download request",
    `Hello ${client.name},`,
    `
      <p>We received your download request for <strong>${escapeHtml(event.name)}</strong> on ${escapeHtml(requestedLabel)}.</p>
      <p>The studio will review your request and confirm when downloads are approved.</p>
      <p><a href="${escapeHtml(galleryUrl)}" style="color:#6b4423;">Open gallery</a></p>
    `,
  );
  const clientWa = `Hi ${client.name}, we received your download request for "${event.name}". We'll confirm once approved.`;

  await Promise.all([
    sendToAdmin(settings, dedupeKey, "download_requested", adminSubject, adminHtml, adminWa, input.clientId, input.eventId),
    sendToClient(settings, dedupeKey, "download_requested", client, input.eventId, clientSubject, clientHtml, clientWa),
  ]);
}

export async function notifyGalleryExpiryUpdated(input: {
  clientId: string;
  eventId: string;
  previousExpiry: string;
  nextExpiry: string;
}) {
  const dedupeKey = `gallery-expiry:${input.eventId}:${input.nextExpiry || "cleared"}:${input.previousExpiry || "none"}`;
  if (!(await tryClaimDispatch(dedupeKey, { kind: "gallery_expiry_updated", ...input }))) return;

  const [settings, client, event] = await Promise.all([
    getNotificationSettings(),
    loadClient(input.clientId),
    loadEvent(input.eventId),
  ]);
  const galleryUrl = clientEventUrl(input.eventId);
  const prevLabel = input.previousExpiry.trim() || "not set";
  const nextLabel = input.nextExpiry.trim() || "removed (open-ended access)";

  const clientSubject = `Gallery access updated — ${event.name}`;
  const clientHtml = emailShell(
    "Your gallery access date changed",
    `Hello ${client.name},`,
    `
      <p>The studio updated access for <strong>${escapeHtml(event.name)}</strong>.</p>
      <p><strong>Previous expiry:</strong> ${escapeHtml(prevLabel)}<br/>
      <strong>Updated expiry:</strong> ${escapeHtml(nextLabel)}</p>
      ${input.nextExpiry ? expiryLine(input.nextExpiry) : "<p>Your gallery currently has no fixed expiry date.</p>"}
      <p><a href="${escapeHtml(galleryUrl)}" style="color:#6b4423;">Open your gallery</a></p>
    `,
  );
  const clientWa = [
    `Hi ${client.name}, your gallery "${event.name}" access was updated.`,
    `New expiry: ${nextLabel}.`,
    galleryUrl,
    input.nextExpiry ? expiryLineText(input.nextExpiry) : "",
  ]
    .filter(Boolean)
    .join("\n");

  await sendToClient(settings, dedupeKey, "gallery_invitation", client, input.eventId, clientSubject, clientHtml, clientWa);
}