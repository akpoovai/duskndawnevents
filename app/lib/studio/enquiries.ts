import "server-only";

import { adminDb } from "../firebase-admin";
import { PlatformError } from "../platform";
import { ENQUIRY_STATUSES } from "./constants";
import { PUBLIC_EVENT_TYPES, PUBLIC_SERVICES_INTERESTED } from "../../content/enquiry-options";
import { enquiryDigest, releaseEnquiryEmail, reserveEnquiryEmail, reserveEnquirySource } from "./enquiry-guard";
import { notifyClient } from "./notifications";

export class EnquiryInputError extends Error {
  constructor() {
    super("Enquiry input was rejected.");
  }
}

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

function timestampMs(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && "toMillis" in value && typeof (value as { toMillis: () => number }).toMillis === "function") {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Number(value ?? 0);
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
    createdAt: timestampMs(data.createdAt),
    updatedAt: timestampMs(data.updatedAt),
    convertedClientId: data.convertedClientId ? String(data.convertedClientId) : null,
    convertedEventId: data.convertedEventId ? String(data.convertedEventId) : null,
  };
}

export async function listEnquiries(status?: string, search?: string) {
  const snapshot = await adminDb.collection("enquiries").get();
  let rows = snapshot.docs.map((doc) => enquiryFrom(doc.id, doc.data()));
  rows.sort((a, b) => b.createdAt - a.createdAt);

  const filterStatus = status && status !== "all" ? status : "";
  if (filterStatus) {
    const target =
      filterStatus === "pending"
        ? "new"
        : filterStatus === "quotation_sent"
          ? "follow_up"
          : filterStatus === "closed"
            ? "closed_lost"
            : (filterStatus as (typeof ENQUIRY_STATUSES)[number]);
    if (ENQUIRY_STATUSES.includes(target) || filterStatus === "quotation_sent" || filterStatus === "closed") {
      rows = rows.filter((row) => row.status === target);
    }
  }

  const needle = (search ?? "").trim().toLowerCase();
  if (!needle) return rows.slice(0, 200);
  return rows
    .filter((row) =>
      `${row.name} ${row.email} ${row.phone} ${row.eventType} ${row.eventDate} ${row.venue} ${row.location} ${row.servicesInterestedIn} ${row.sourceService} ${row.message}`
        .toLowerCase()
        .includes(needle),
    )
    .slice(0, 200);
}

export async function getEnquiry(enquiryId: string) {
  const snap = await adminDb.collection("enquiries").doc(enquiryId).get();
  if (!snap.exists) throw new PlatformError(404, "Enquiry not found.");
  return enquiryFrom(enquiryId, snap.data() ?? {});
}

async function confirmedEnquiryId(enquiryId: string) {
  const snap = await adminDb.collection("enquiries").doc(enquiryId).get();
  return snap.exists ? enquiryId : null;
}

export async function createEnquiry(body: Record<string, unknown>, sourceKey: string | null) {
  if (publicHoneypotTriggered(body)) {
    if (sourceKey) await reserveEnquirySource(enquiryDigest(`source:${sourceKey}`));
    console.info("Enquiry submission spam");
    return { status: "accepted" as const };
  }
  const input = enquiryInput(body);
  const contentHash = enquiryDigest(
    [input.email, input.phoneDigits, input.eventType, input.servicesInterestedIn, input.venue, input.eventDate, input.message].join("\n"),
  );
  const enquiryId = contentHash.slice(0, 32);
  const emailHash = enquiryDigest(`email:${input.email}`);
  const emailGuard = await reserveEnquiryEmail(emailHash, contentHash);
  if (emailGuard === "duplicate") {
    const existingId = await confirmedEnquiryId(enquiryId);
    if (existingId) return { status: "accepted" as const, id: existingId };
  } else if (emailGuard === "limited") {
    console.info("Enquiry submission limited");
    return { status: "limited" as const };
  }
  if (sourceKey) {
    const sourceGuard = await reserveEnquirySource(enquiryDigest(`source:${sourceKey}`));
    if (sourceGuard === "limited") {
      await releaseEnquiryEmail(emailHash, contentHash);
      console.info("Enquiry submission limited");
      return { status: "limited" as const };
    }
  }
  const now = Date.now();
  const record = {
    name: input.name,
    phone: input.phone,
    email: input.email,
    eventType: input.eventType,
    eventDate: input.eventDate,
    location: input.venue,
    venue: input.venue,
    servicesInterestedIn: input.servicesInterestedIn,
    sourceService: input.sourceService,
    message: input.message,
    status: "new" as const,
    internalNotes: "",
    followUpNotes: "",
    budget: "",
    photography: "",
    videography: "",
    packageInterest: "",
    services: input.servicesInterestedIn,
    createdAt: now,
    updatedAt: now,
    convertedClientId: null,
    convertedEventId: null,
  };
  const enquiryRef = adminDb.collection("enquiries").doc(enquiryId);
  const stored = await adminDb.runTransaction(async (transaction) => {
    const existing = await transaction.get(enquiryRef);
    if (existing.exists) return false;
    transaction.set(enquiryRef, { ...record, contentHash });
    return true;
  });
  if (!stored) {
    await releaseEnquiryEmail(emailHash, contentHash);
    const existingId = await confirmedEnquiryId(enquiryId);
    if (!existingId) throw new Error("Enquiry was not stored.");
    return { status: "accepted" as const, id: existingId };
  }
  const confirmedId = await confirmedEnquiryId(enquiryId);
  if (!confirmedId) throw new Error("Enquiry was not stored.");
  try {
    const safe = {
      name: escapeHtml(input.name),
      phone: escapeHtml(input.phone),
      email: escapeHtml(input.email),
      eventType: escapeHtml(input.eventType),
      eventDate: escapeHtml(input.eventDate || "TBD"),
      services: escapeHtml(input.servicesInterestedIn),
      source: escapeHtml(input.sourceService),
      message: escapeHtml(input.message).replaceAll("\n", "<br>"),
    };
    await notifyClient(
      {
        channel: "email",
        to: process.env.STUDIO_NOTIFICATION_EMAIL?.trim() || input.email,
        subject: `New enquiry from ${input.name}`,
        body: `<p>New enquiry from <strong>${safe.name}</strong> (${safe.phone}, ${safe.email}).</p><p>Event: ${safe.eventType} on ${safe.eventDate}.</p><p>Services: ${safe.services}. ${safe.source ? `From: ${safe.source}.` : ""}</p><p>${safe.message}</p>`,
        template: "enquiry_received",
      },
      ["email"],
    );
  } catch (error) {
    console.error("Enquiry notification failed", error instanceof Error ? error.name : "Error");
  }
  return { status: "accepted" as const, id: confirmedId };
}

function enquiryInput(body: Record<string, unknown>) {
  const name = plainText(body.name, 180);
  const email = plainText(body.email, 180).toLowerCase();
  const phone = plainText(body.phone, 40);
  const eventType = plainText(body.eventType, 80);
  const servicesInterestedIn = plainText(body.servicesInterestedIn, 80);
  const venue = plainText(typeof body.venue === "string" && body.venue.trim() ? body.venue : body.location, 240);
  const message = plainText(body.message, 4000, true);
  const eventDate = plainText(body.eventDate, 10);
  const sourceService = plainText(body.sourceService, 180);
  const phoneDigits = phone.replace(/\D/g, "");
  if (
    !name ||
    !email ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/i.test(email) ||
    phoneDigits.length < 8 ||
    phoneDigits.length > 15 ||
    !venue ||
    !message
  ) {
    throw new EnquiryInputError();
  }
  if (!PUBLIC_EVENT_TYPES.includes(eventType as (typeof PUBLIC_EVENT_TYPES)[number])) throw new EnquiryInputError();
  if (!PUBLIC_SERVICES_INTERESTED.includes(servicesInterestedIn as (typeof PUBLIC_SERVICES_INTERESTED)[number])) {
    throw new EnquiryInputError();
  }
  if (eventDate && !isDate(eventDate)) throw new EnquiryInputError();
  return { name, email, phone, phoneDigits, eventType, servicesInterestedIn, venue, message, eventDate, sourceService };
}

/** Only our dedicated off-screen field counts; ignore injected third-party `company` fields. */
function publicHoneypotTriggered(body: Record<string, unknown>) {
  const honeypot = body.hp_leave_blank;
  return typeof honeypot === "string" && honeypot.trim().length > 0;
}

function plainText(value: unknown, max: number, multiline = false) {
  if (value == null) return "";
  if (typeof value !== "string") throw new EnquiryInputError();
  if (value.length > max) throw new EnquiryInputError();
  const withoutControls = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  const text = multiline ? withoutControls : withoutControls.replace(/[\r\n\t]/g, " ");
  return text.replace(/<[^>]*>/g, "").replace(/[ \t]+\n/g, "\n").trim();
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function updateEnquiry(
  enquiryId: string,
  patch: { status?: string; internalNotes?: string; followUpNotes?: string },
) {
  const ref = adminDb.collection("enquiries").doc(enquiryId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Enquiry not found.");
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