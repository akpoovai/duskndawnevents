import "server-only";

/** Public site origin for links in emails and WhatsApp (no trailing slash). */
export function getPublicOrigin() {
  const configured =
    process.env.PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (configured) {
    const withScheme = configured.startsWith("http") ? configured : `https://${configured}`;
    return withScheme.replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

export function clientLoginUrl() {
  return `${getPublicOrigin()}/client/login`;
}

export function clientEventUrl(eventId: string) {
  return `${getPublicOrigin()}/client/events/${eventId}`;
}

export function adminManageGalleryUrl(clientId: string, eventId: string, tab?: string) {
  const base = `${getPublicOrigin()}/admin/manage-clients/${clientId}/events/${eventId}`;
  return tab ? `${base}?tab=${tab}` : base;
}