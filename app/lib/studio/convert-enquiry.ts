import "server-only";

import { randomBytes } from "node:crypto";
import { adminAuth, adminDb } from "../firebase-admin";
import { ensureDefaultSubGallery } from "./sub-galleries";
import { getOrCreateAlbum } from "./albums";
import { logActivity } from "./activity";
import { markEnquiryConverted } from "./enquiries";

export async function convertEnquiry(enquiryId: string, staffUid: string) {
  const ref = adminDb.collection("enquiries").doc(enquiryId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Enquiry not found.");
  const data = snap.data() ?? {};
  if (data.status === "converted") throw new Error("Enquiry was already converted.");
  const email = String(data.email ?? "").toLowerCase();
  const name = String(data.name ?? "").trim();
  if (!email || !name) throw new Error("Enquiry is missing contact details.");
  const password = randomBytes(9).toString("base64url");
  let uid = "";
  try {
    const created = await adminAuth.createUser({ email, password, displayName: name });
    uid = created.uid;
    const now = Date.now();
    const bookingId = `DD-${Date.now().toString(36).toUpperCase()}`;
    const profile = {
      name,
      email,
      phone: String(data.phone ?? ""),
      address: String(data.location ?? ""),
      brideName: "",
      groomName: "",
      bridePhone: "",
      groomPhone: "",
      notes: String(data.message ?? ""),
      internalNotes: `Converted from enquiry ${enquiryId}. Event type: ${data.eventType}. Budget: ${data.budget}.`,
      bookingId,
      status: "active",
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    await adminDb.collection("users").doc(uid).set({ role: "client", status: "active", name, email, createdAt: now });
    await adminDb.collection("clients").doc(uid).set(profile);
    const eventId = crypto.randomUUID();
    const eventDate = String(data.eventDate ?? "").match(/^\d{4}-\d{2}-\d{2}$/)
      ? data.eventDate
      : new Date().toISOString().slice(0, 10);
    const eventRecord = {
      clientId: uid,
      clientName: name,
      parentEventId: null,
      name: String(data.eventType || "Wedding"),
      type: String(data.eventType || "Wedding"),
      date: eventDate || now.toString().slice(0, 10),
      startTime: "",
      endTime: "",
      venue: String(data.venue ?? ""),
      location: String(data.location ?? ""),
      contactPhone: String(data.phone ?? ""),
      notes: String(data.message ?? ""),
      internalNotes: `From enquiry. Package interest: ${data.packageInterest}. Services: ${data.services}.`,
      status: "enquiry",
      totalAmount: 0,
      advancePayment: 0,
      amountPaid: 0,
      paymentStatus: "pending",
      pendingBalance: 0,
      galleryExpiryDate: "",
      videoExpiryDate: "",
      watermarkEnabled: false,
      allowGalleryZip: false,
      allowVideoDownloads: false,
      archived: false,
      team: [],
      selectionLimit: 300,
      selectionEnabled: true,
      downloadsEnabled: false,
      selectionsLocked: false,
      selectionCompletedAt: null,
      lastSubmittedAt: null,
      selectionDeadline: "",
      selectionCount: 0,
      mediaCount: 0,
      downloadCount: 0,
      downloadLimit: 0,
      createdAt: now,
      updatedAt: now,
    };
    await adminDb.collection("events").doc(eventId).set(eventRecord);
    await adminDb.collection("events").doc(eventId).collection("members").doc(staffUid).set({ role: "owner", createdAt: now });
    await ensureDefaultSubGallery(eventId);
    await getOrCreateAlbum(eventId);
    await markEnquiryConverted(enquiryId, uid, eventId);
    await logActivity({ type: "enquiry_converted", clientId: uid, eventId, actorUid: staffUid, actorRole: "staff", metadata: { enquiryId } });
    return { clientId: uid, eventId, temporaryPassword: password, bookingId };
  } catch (error) {
    if (uid) await adminAuth.deleteUser(uid).catch(() => undefined);
    throw error;
  }
}