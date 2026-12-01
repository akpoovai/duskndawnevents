import "server-only";

import { randomBytes } from "node:crypto";
import { adminAuth, adminDb } from "../firebase-admin";
import { getOrCreateAlbum } from "./albums";
import { logActivity } from "./activity";
import { getEnquiry, markEnquiryConverted } from "./enquiries";

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function convertEnquiry(enquiryId: string, staffUid: string) {
  const enquiry = await getEnquiry(enquiryId);
  if (enquiry.status === "converted" && enquiry.convertedClientId && enquiry.convertedEventId) {
    const client = await adminDb.collection("clients").doc(enquiry.convertedClientId).get();
    if (client.exists) {
      return {
        clientId: enquiry.convertedClientId,
        eventId: enquiry.convertedEventId,
        temporaryPassword: null,
        alreadyConverted: true,
      };
    }
  }

  const data = enquiry;
  const email = data.email.toLowerCase();
  const name = data.name.trim();
  if (!email || !name) throw new Error("Enquiry is missing contact details.");

  let uid = enquiry.convertedClientId ?? "";
  let eventId = enquiry.convertedEventId ?? "";
  let temporaryPassword: string | null = null;

  const existingClient = await adminDb.collection("clients").where("email", "==", email).limit(1).get();
  if (!uid && !existingClient.empty) {
    uid = existingClient.docs[0].id;
  }

  if (!uid) {
    const password = randomBytes(9).toString("base64url");
    temporaryPassword = password;
    try {
      const created = await adminAuth.createUser({ email, password, displayName: name });
      uid = created.uid;
      const now = Date.now();
      const bookingId = `DD-${Date.now().toString(36).toUpperCase()}`;
      const profile = {
        name,
        email,
        phone: data.phone,
        address: data.venue || data.location,
        brideName: "",
        groomName: "",
        bridePhone: "",
        groomPhone: "",
        notes: "",
        internalNotes: `Converted from enquiry ${enquiryId}.`,
        bookingId,
        status: "active",
        galleryStatus: "ongoing_selection",
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      await adminDb.collection("users").doc(uid).set({ role: "client", status: "active", name, email, createdAt: now });
      await adminDb.collection("clients").doc(uid).set(profile);
    } catch (error) {
      if (uid) await adminAuth.deleteUser(uid).catch(() => undefined);
      throw error;
    }
  }

  if (!eventId) {
    const existingEvents = await adminDb.collection("events").where("clientId", "==", uid).limit(5).get();
    const linked = existingEvents.docs.find((doc) => String(doc.data()?.notes ?? "").includes(enquiryId));
    if (linked) {
      eventId = linked.id;
    }
  }

  if (!eventId) {
    const now = Date.now();
    eventId = crypto.randomUUID();
    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(data.eventDate) ? data.eventDate : todayKey();
    const galleryName = data.eventType || name;
    const eventRecord = {
      clientId: uid,
      clientName: name,
      parentEventId: null,
      name: galleryName,
      type: data.eventType || "Wedding",
      date: eventDate,
      startTime: "",
      endTime: "",
      venue: data.venue,
      location: data.location || data.venue,
      contactPhone: data.phone,
      notes: data.message,
      internalNotes: `From enquiry ${enquiryId}. Services: ${data.servicesInterestedIn}.`,
      status: "confirmed",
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
      selectionLimit: 50,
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
    await getOrCreateAlbum(eventId);
  }

  await markEnquiryConverted(enquiryId, uid, eventId);
  await logActivity({
    type: "enquiry_converted",
    clientId: uid,
    eventId,
    actorUid: staffUid,
    actorRole: "staff",
    metadata: { enquiryId },
  });
  return { clientId: uid, eventId, temporaryPassword, alreadyConverted: false };
}