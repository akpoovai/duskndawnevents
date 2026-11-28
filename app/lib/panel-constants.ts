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

export const PAYMENT_METHOD_OPTIONS = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
  { value: "online", label: "Online" },
  { value: "other", label: "Other" },
];