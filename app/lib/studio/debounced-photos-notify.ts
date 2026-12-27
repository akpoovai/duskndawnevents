type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

/** Debounce client/admin upload notifications so one batch sends a single Event A dispatch. */
export function createPhotosUploadNotifier(call: Call, eventId: string, delayMs = 8000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void call(`/api/admin/events/${eventId}/notifications`, {
        method: "POST",
        body: JSON.stringify({ action: "photos_uploaded" }),
      }).catch(() => undefined);
    }, delayMs);
  };
}