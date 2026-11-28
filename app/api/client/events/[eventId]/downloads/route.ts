import { createDownloadJob } from "../../../../../lib/studio/downloads";
import { PlatformError } from "../../../../../lib/platform";
import { clientEvent, handlePlatform, readJson } from "../../../../../lib/studio/client-route-helpers";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(async () => {
    const { session, event } = await clientEvent(request, eventId);
    if (!event.downloadsEnabled) throw new PlatformError(403, "Downloads are not enabled.");
    const body = await readJson(request);
    const type = String((body as { type?: unknown }).type ?? "gallery") as "selected" | "gallery" | "sub_gallery";
    const selectedOnly = type === "selected";
    if (type === "gallery" && !event.allowGalleryZip) throw new PlatformError(403, "Full gallery downloads are not enabled.");
    return createDownloadJob({
      eventId,
      clientId: session.uid,
      type,
      subGalleryId: String((body as { subGalleryId?: unknown }).subGalleryId ?? "") || null,
      selectedOnly,
    });
  });
}