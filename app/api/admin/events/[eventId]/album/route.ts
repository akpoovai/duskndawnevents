import { albumDesignUrl, completeAlbumDesign, getOrCreateAlbum, presignAlbumDesignUpload } from "../../../../../lib/studio/albums";
import { handlePlatform, ownedEvent, readJson } from "../../../../../lib/studio/route-helpers";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    const album = await getOrCreateAlbum(eventId);
    const designUrl = album.designKey ? await albumDesignUrl(album.designKey) : null;
    return { album, designUrl };
  });
}

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    const body = await readJson(request);
    const action = String((body as { action?: unknown }).action ?? "presign");
    if (action === "complete") {
      return completeAlbumDesign(eventId, String((body as { key?: unknown }).key ?? ""), String((body as { filename?: unknown }).filename ?? "album-design"));
    }
    return presignAlbumDesignUpload(
      eventId,
      String((body as { filename?: unknown }).filename ?? "design.pdf"),
      String((body as { contentType?: unknown }).contentType ?? "application/pdf"),
      Number((body as { size?: unknown }).size ?? 0),
    );
  });
}