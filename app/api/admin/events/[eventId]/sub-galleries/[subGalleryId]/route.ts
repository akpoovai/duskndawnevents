import { handlePlatform, readJson, ownedEvent } from "../../../../../../lib/studio/route-helpers";
import { deleteSubGallery, updateSubGallery } from "../../../../../../lib/studio/sub-galleries";

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string; subGalleryId: string }> }) {
  const { eventId, subGalleryId } = await context.params;
  return handlePlatform(async () => {
    await ownedEvent(request, eventId);
    const body = await readJson(request);
    return updateSubGallery(eventId, subGalleryId, body as Record<string, unknown>);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string; subGalleryId: string }> }) {
  const { eventId, subGalleryId } = await context.params;
  return handlePlatform(async () => {
    await ownedEvent(request, eventId);
    return deleteSubGallery(eventId, subGalleryId);
  });
}