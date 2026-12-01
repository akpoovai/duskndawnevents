import "server-only";

import { adminDb } from "../firebase-admin";
import { ENQUIRY_STATUSES } from "./constants";
import { PUBLIC_EVENT_TYPES, PUBLIC_SERVICES_INTERESTED } from "../../content/enquiry-options";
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
  servicesInterestedIn: string;
  sourceService: string;
  message: string;
  status: (typeof ENQUIRY_STATUSES)[number];
  internalNotes: string;
  followUpNotes: string;
  budget: string;
  photography: string;
  videography: string;
  packageInterest: string;
  services: string;
  createdAt: number;
  updatedAt: number;
  convertedClientId: string | null;
  convertedEventId: string | null;
};

function normalizeStatus(value: unknown): (typeof ENQUIRY_STATUSES)[number] {
  if (typeof value !== "string") return "new";
  if (value === "quotation_sent") return "follow_up";
  if (value === "closed") return "closed_lost";
  return ENQUIRY_STATUSES.includes(value as (typeof ENQUIRY_STATUSES)[number])
    ? (value as (typeof ENQUIRY_STATUSES)[number])
    : "new";
}

function enquiryFrom(id: string, data: FirebaseFirestore.DocumentData): EnquiryRecord {
  return {
    id,
    name: String(data.name ?? ""),
    phone: String(data.phone ?? ""),
    email: String(data.email ?? "").toLowerCase(),
    eventType: String(data.eventType ?? ""),
    eventDate: String(data.eventDate ?? ""),
    location: String(data.location ?? ""),
    venue: String(data.venue ?? data.location ?? ""),
    servicesInterestedIn: String(data.servicesInterestedIn ?? data.services ?? data.packageInterest ?? ""),
    sourceService: String(data.sourceService ?? ""),
    message: String(data.message ?? ""),
    status: normalizeStatus(data.status),
    internalNotes: String(data.internalNotes ?? ""),
    followUpNotes: String(data.followUpNotes ?? ""),
    budget: String(data.budget ?? ""),
    photography: String(data.photography ?? ""),
    videography: String(data.videography ?? ""),
    packageInterest: String(data.packageInterest ?? ""),
    services: String(data.services ?? ""),
    createdAt: Number(data.createdAt ?? 0),
    updatedAt: Number(data.updatedAt ?? 0),
    convertedClientId: data.convertedClientId ? String(data.convertedClientId) : null,
    convertedEventId: data.convertedEventId ? String(data.convertedEventId) : null,
  };
}

export async function listEnquiries(status?: string, search?: string) {
  let rows: EnquiryRecord[];
  if (status && ENQUIRY_STATUSES.includes(status as (typeof ENQUIRY_STATUSES)[number])) {
    const snapshot = await adminDb.collection("enquiries").where("status", "==", status).get();
    rows = snapshot.docs.map((doc) => enquiryFrom(doc.id, doc.data()));
  } else {
    const snapshot = await adminDb.collection("enquiries").get();
    rows = snapshot.docs.map((doc) => enquiryFrom(doc.id, doc.data()));
  }
  rows.sort((a, b) => b.createdAt - a.createdAt);
  const needle = (search ?? "").trim().toLowerCase();
  if (!needle) return rows.slice(0, 200);
  return rows
    .filter((row) =>
      `${row.name} ${row.email} ${row.phone} ${row.eventType} ${row.servicesInterestedIn} ${row.sourceService} ${row.message}`
        .toLowerCase()
        .includes(needle),
    )
    .slice(0, 200);
}

export async function getEnquiry(enquiryId: string) {
  const snap = await adminDb.collection("enquiries").doc(enquiryId).get();
  if (!snap.exists) throw new Error("Enquiry not found.");
  return enquiryFrom(enquiryId, snap.data() ?? {});
}

export async function createEnquiry(body: Record<string, unknown>) {
  const name = String(body.name ?? "").trim().slice(0, 180);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 180);
  const phone = String(body.phone ?? "").trim().slice(0, 40);
  const eventType = String(body.eventType ?? "").trim();
  const servicesInterestedIn = String(body.servicesInterestedIn ?? "").trim();
  const phoneDigits = phone.replace(/\D/g, "");
  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phoneDigits.length < 8 || phoneDigits.length > 15) {
    throw new Error("Name, a valid email, and phone number are required.");
  }
  if (!eventType || !PUBLIC_EVENT_TYPES.includes(eventType as (typeof PUBLIC_EVENT_TYPES)[number])) {
    throw new Error("Please select a valid event type.");
  }
  if (
    !servicesInterestedIn ||
    !PUBLIC_SERVICES_INTERESTED.includes(servicesInterestedIn as (typeof PUBLIC_SERVICES_INTERESTED)[number])
  ) {
    throw new Error("Please select the services you are interested in.");
  }
  const now = Date.now();
  const recent = await adminDb.collection("enquiries").where("email", "==", email).limit(5).get();
  if (recent.docs.some((doc) => now - Number(doc.data().createdAt ?? 0) < 2 * 60 * 1000)) {
    throw new Error("We already received your enquiry. We will be in touch shortly.");
  }
  const record = {
    name,
    phone,
    email,
    eventType,
    eventDate: String(body.eventDate ?? "").trim().slice(0, 10),
    location: String(body.location ?? body.venue ?? "").trim().slice(0, 240),
    venue: String(body.venue ?? body.location ?? "").trim().slice(0, 240),
    servicesInterestedIn,
    sourceService: String(body.sourceService ?? "").trim().slice(0, 180),
    message: String(body.message ?? "").trim().slice(0, 4000),
    status: "new" as const,
    internalNotes: "",
    followUpNotes: "",
    budget: "",
    photography: "",
    videography: "",
    packageInterest: "",
    services: servicesInterestedIn,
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
      body: `<p>New enquiry from <strong>${name}</strong> (${phone}, ${email}).</p><p>Event: ${record.eventType} on ${record.eventDate || "TBD"}.</p><p>Services: ${record.servicesInterestedIn}. ${record.sourceService ? `From: ${record.sourceService}.` : ""}</p><p>${record.message}</p>`,
      template: "enquiry_received",
    },
    ["email"],
  );
  return enquiryFrom(ref.id, { ...record });
}

export async function updateEnquiry(
  enquiryId: string,
  patch: { status?: string; internalNotes?: string; followUpNotes?: string },
) {
  const ref = adminDb.collection("enquiries").doc(enquiryId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Enquiry not found.");
  const current = snap.data() ?? {};
  let status = current.status;
  if (patch.status) {
    const next = patch.status === "quotation_sent" ? "follow_up" : patch.status;
    if (ENQUIRY_STATUSES.includes(next as (typeof ENQUIRY_STATUSES)[number])) {
      status = next;
    }
  }
  await ref.update({
    status,
    ...(typeof patch.internalNotes === "string" ? { internalNotes: patch.internalNotes.trim().slice(0, 8000) } : {}),
    ...(typeof patch.followUpNotes === "string" ? { followUpNotes: patch.followUpNotes.trim().slice(0, 8000) } : {}),
    updatedAt: Date.now(),
  });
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