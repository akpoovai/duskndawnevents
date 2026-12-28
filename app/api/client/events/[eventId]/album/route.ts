import { albumDesignUrl, clientAlbumAction, getOrCreateAlbum } from "../../../../../lib/studio/albums";
import { assertClientGalleryUnlocked, clientEvent, handlePlatform, readJson } from "../../../../../lib/studio/client-route-helpers";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const { event } = await clientEvent(request, eventId);
    assertClientGalleryUnlocked(event);
    const album = await getOrCreateAlbum(eventId);
    const designUrl = album.designKey ? await albumDesignUrl(album.designKey) : null;
    return { album, designUrl };
  });
}

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const { session, event } = await clientEvent(request, eventId);
    assertClientGalleryUnlocked(event);
    const body = await readJson(request);
    const action = (body as { action?: unknown }).action === "revision" ? "revision" : "approve";
    return clientAlbumAction(eventId, session.uid, action, String((body as { notes?: unknown }).notes ?? ""));
  });
}