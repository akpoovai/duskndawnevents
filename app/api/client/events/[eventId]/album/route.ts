import { albumDesignUrl, clientAlbumAction, getOrCreateAlbum } from "../../../../../lib/studio/albums";
import { clientEvent, handlePlatform, readJson } from "../../../../../lib/studio/client-route-helpers";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(async () => {
    await clientEvent(request, eventId);
    const album = await getOrCreateAlbum(eventId);
    const designUrl = album.designKey ? await albumDesignUrl(album.designKey) : null;
    return { album, designUrl };
  });
}

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(async () => {
    const { session } = await clientEvent(request, eventId);
    const body = await readJson(request);
    const action = (body as { action?: unknown }).action === "revision" ? "revision" : "approve";
    return clientAlbumAction(eventId, session.uid, action, String((body as { notes?: unknown }).notes ?? ""));
  });
}