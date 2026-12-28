import { handlePlatform, PlatformError, readJson } from "../../../../../lib/platform";
import { markGalleryReadyAndNotify, notifyPhotosUploaded } from "../../../../../lib/studio/gallery-event-notifications";

type Body = { action?: string; clientId?: string };

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  return handlePlatform(request, async () => {
    const { eventId } = await context.params;
    const body = (await readJson(request)) as Body;
    const action = String(body.action ?? "");
    if (action === "photos_uploaded") {
      return notifyPhotosUploaded(request, eventId);
    }
    if (action === "gallery_ready") {
      const clientId = String(body.clientId ?? "").trim();
      if (!clientId) throw new PlatformError(400, "clientId is required.");
      return markGalleryReadyAndNotify(request, clientId, eventId);
    }
    throw new PlatformError(400, "Unknown notification action.");
  });
}