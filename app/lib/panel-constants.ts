/** Shared labels for admin/client UI (no server-only). */
export const EVENT_STATUS_LABELS: Record<string, string> = {
  enquiry: "Enquiry",
  quotation_sent: "Quotation sent",
  follow_up: "Follow-up",
  booking_confirmed: "Booking confirmed",
  advance_paid: "Advance paid",
  upcoming: "Upcoming event",
  event_completed: "Event completed",
  photos_uploaded: "Photos uploaded",
  client_selection: "Client selection",
  selection_completed: "Selection completed",
  album_design: "Album design",
  client_approval: "Client approval",
  printing: "Printing",
  final_delivery: "Final delivery",
  closed: "Closed",
  cancelled: "Cancelled",
  pending: "Enquiry",
  confirmed: "Booking confirmed",
  completed: "Event completed",
};

export const EVENT_STATUS_OPTIONS = Object.entries(EVENT_STATUS_LABELS)
  .filter(([key]) => !["pending", "confirmed", "completed"].includes(key))
  .map(([value, label]) => ({ value, label }));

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

export const ENQUIRY_STATUS_LABELS: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  follow_up: "Follow-up",
  quotation_sent: "Follow-up",
  confirmed: "Confirmed",
  converted: "Converted to client",
  closed_lost: "Closed / lost",
  closed: "Closed / lost",
};

export const ENQUIRY_STATUS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "follow_up", label: "Follow-up" },
  { value: "confirmed", label: "Confirmed" },
  { value: "converted", label: "Converted to client" },
  { value: "closed_lost", label: "Closed / lost" },
];

export const CLIENT_RELATIONSHIP_LABELS: Record<string, string> = {
  lead: "Lead",
  active: "Active client",
  completed: "Completed",
  archived: "Archived",
};

export const ALBUM_REVIEW_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  awaiting_client_review: "Awaiting client review",
  revision_requested: "Revision requested",
  awaiting_final_approval: "Awaiting final approval",
  finally_approved: "Approved",
  reopened: "Reopened",
};

export const ALBUM_PRODUCTION_STATUS_LABELS: Record<string, string> = {
  not_started: "Ready for production",
  sent_for_printing: "Sent for printing",
  printing: "Printing",
  ready: "Ready for delivery",
  delivered: "Delivered",
};

export const ALBUM_PAGE_STATUS_LABELS: Record<string, string> = {
  awaiting_review: "Awaiting review",
  approved: "Approved",
  changes_requested: "Changes requested",
};

export const PAYMENT_METHOD_OPTIONS = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
  { value: "online", label: "Online" },
  { value: "other", label: "Other" },
];