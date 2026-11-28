export const EVENT_TYPES = [
  "Wedding",
  "Reception",
  "Engagement",
  "Birthday",
  "Puberty Function",
  "Maternity",
  "Pre-Wedding",
  "Post-Wedding",
  "Mehendi",
  "Haldi",
  "Other",
] as const;

export const EVENT_STATUSES = [
  "enquiry",
  "quotation_sent",
  "follow_up",
  "booking_confirmed",
  "advance_paid",
  "upcoming",
  "event_completed",
  "photos_uploaded",
  "client_selection",
  "selection_completed",
  "album_design",
  "client_approval",
  "printing",
  "final_delivery",
  "closed",
  "cancelled",
] as const;

/** @deprecated legacy values stored on older events */
export const LEGACY_EVENT_STATUSES = ["pending", "confirmed", "completed"] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number] | (typeof LEGACY_EVENT_STATUSES)[number];

export function normalizeEventStatus(value: unknown): EventStatus {
  if (typeof value !== "string") return "enquiry";
  if ((EVENT_STATUSES as readonly string[]).includes(value)) return value as EventStatus;
  if (value === "pending") return "enquiry";
  if (value === "confirmed") return "booking_confirmed";
  if (value === "completed") return "event_completed";
  return "enquiry";
}

export const PAYMENT_METHODS = ["upi", "cash", "bank_transfer", "card", "online", "other"] as const;
export const PAYMENT_STATUSES = ["pending", "partially_paid", "paid"] as const;

export const DOCUMENT_TYPES = [
  "agreement",
  "terms",
  "invoice",
  "receipt",
  "quotation",
  "consent",
  "other",
] as const;

export const ALBUM_STATUSES = [
  "selection_pending",
  "selection_completed",
  "design_in_progress",
  "design_uploaded",
  "client_review",
  "revision_requested",
  "approved",
  "printing",
  "printed",
  "delivered",
] as const;

export const ENQUIRY_STATUSES = ["new", "contacted", "quotation_sent", "follow_up", "converted", "closed"] as const;