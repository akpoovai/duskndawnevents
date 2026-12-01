export const PUBLIC_EVENT_TYPES = [
  "Wedding",
  "Reception",
  "Engagement",
  "Pre-Wedding",
  "Birthday",
  "Maternity",
  "Corporate Event",
  "Other",
] as const;

export const PUBLIC_SERVICES_INTERESTED = [
  "Photography",
  "Videography / Cinematography",
  "Photography + Videography",
  "Albums & Prints",
  "Other / Custom Requirements",
] as const;

export type PublicEventType = (typeof PUBLIC_EVENT_TYPES)[number];
export type PublicServicesInterested = (typeof PUBLIC_SERVICES_INTERESTED)[number];