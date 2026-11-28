import "server-only";

import { adminDb } from "../firebase-admin";
import { ENQUIRY_STATUSES } from "./constants";
import { logActivity } from "./activity";
import { notifyClient } from "./notifications";

export type EnquiryRecord = {
  id: string;
  name: string;
  phone: string;
  email: string;
  eventType: string;
  eventDate: string;
  location: string;
  venue: string;
  budget: string;
  photography: string;
  videography: string;
  packageInterest: string;
  services: string;
  message: string;
  status: (typeof ENQUIRY_STATUSES)[number];
  createdAt: number;
  updatedAt: number;
  convertedClientId: string | null;
  convertedEventId: string | null;
};

function enquiryFrom(id: string, data: FirebaseFirestore.DocumentData): EnquiryRecord {
  return {
    id,
    name: String(data.name ?? ""),
    phone: String(data.phone ?? ""),
    email: String(data.email ?? "").toLowerCase(),
    eventType: String(data.eventType ?? ""),
    eventDate: String(data.eventDate ?? ""),
    location: String(data.location ?? ""),
    venue: String(data.venue ?? ""),
    budget: String(data.budget ?? ""),
    photography: String(data.photography ?? ""),
    videography: String(data.videography ?? ""),
    packageInterest: String(data.packageInterest ?? ""),
    services: String(data.services ?? ""),
    message: String(data.message ?? ""),
    status: ENQUIRY_STATUSES.includes(data.status) ? data.status : "new",
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
    convertedClientId: data.convertedClientId ? String(data.convertedClientId) : null,
    convertedEventId: data.convertedEventId ? String(data.convertedEventId) : null,
  };
}

export async function listEnquiries(status?: string) {
  let query: FirebaseFirestore.Query = adminDb.collection("enquiries").orderBy("createdAt", "desc");
  if (status && ENQUIRY_STATUSES.includes(status as (typeof ENQUIRY_STATUSES)[number])) {
    query = query.where("status", "==", status);
  }
  const snapshot = await query.limit(200).get();
  return snapshot.docs.map((doc) => enquiryFrom(doc.id, doc.data()));
}

export async function createEnquiry(body: Record<string, unknown>) {
  const name = String(body.name ?? "").trim().slice(0, 180);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 180);
  const phone = String(body.phone ?? "").trim().slice(0, 40);
  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone) {
    throw new Error("Name, email, and phone are required.");
  }
  const now = Date.now();
  const record = {
    name,
    phone,
    email,
    eventType: String(body.eventType ?? "").trim().slice(0, 80),
    eventDate: String(body.eventDate ?? "").trim().slice(0, 10),
    location: String(body.location ?? "").trim().slice(0, 240),
    venue: String(body.venue ?? "").trim().slice(0, 240),
    budget: String(body.budget ?? "").trim().slice(0, 80),
    photography: String(body.photography ?? "").trim().slice(0, 500),
    videography: String(body.videography ?? "").trim().slice(0, 500),
    packageInterest: String(body.packageInterest ?? "").trim().slice(0, 180),
    services: String(body.services ?? "").trim().slice(0, 500),
    message: String(body.message ?? "").trim().slice(0, 4000),
    status: "new" as const,
    createdAt: now,
    updatedAt: now,
    convertedClientId: null,
    convertedEventId: null,
  };
  const ref = await adminDb.collection("enquiries").add(record);
  await notifyClient(
    {
      channel: "email",
      to: process.env.STUDIO_NOTIFICATION_EMAIL?.trim() || email,
      subject: `New enquiry from ${name}`,
      body: `<p>New website enquiry from <strong>${name}</strong> (${phone}, ${email}).</p><p>Event: ${record.eventType} on ${record.eventDate || "TBD"} at ${record.location || record.venue || "TBD"}.</p><p>${record.message}</p>`,
      template: "enquiry_received",
    },
    ["email"],
  );
  return enquiryFrom(ref.id, { ...record });
}

export async function updateEnquiry(enquiryId: string, patch: { status?: string; notes?: string }) {
  const ref = adminDb.collection("enquiries").doc(enquiryId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Enquiry not found.");
  const status = patch.status && ENQUIRY_STATUSES.includes(patch.status as (typeof ENQUIRY_STATUSES)[number]) ? patch.status : snap.data()?.status;
  await ref.update({ status, updatedAt: Date.now() });
  const updated = await ref.get();
  return enquiryFrom(enquiryId, updated.data() ?? {});
}

export async function markEnquiryConverted(enquiryId: string, clientId: string, eventId: string) {
  const ref = adminDb.collection("enquiries").doc(enquiryId);
  await ref.update({
    status: "converted",
    convertedClientId: clientId,
    convertedEventId: eventId,
    updatedAt: Date.now(),
  });
}