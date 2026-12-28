import { PlatformError } from "../../../../../../lib/platform";
import { handlePlatform, ownedEvent, readJson } from "../../../../../../lib/studio/route-helpers";
import { deleteSubGallery, updateSubGallery } from "../../../../../../lib/studio/sub-galleries";

function mapFolderError(error: unknown): never {
  if (error instanceof Error) {
    const status =
      error.message.includes("contains") ||
      error.message.includes("already exists") ||
      error.message.includes("cannot be deleted")
        ? 409
        : 400;
    throw new PlatformError(status, error.message);
  }
  throw error;
}

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string; subGalleryId: string }> }) {
  const { eventId, subGalleryId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    const body = await readJson(request);
    try {
      return await updateSubGallery(eventId, subGalleryId, body as Record<string, unknown>);
    } catch (error) {
      mapFolderError(error);
    }
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string; subGalleryId: string }> }) {
  const { eventId, subGalleryId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    try {
      return await deleteSubGallery(eventId, subGalleryId);
    } catch (error) {
      mapFolderError(error);
    }
  });
}