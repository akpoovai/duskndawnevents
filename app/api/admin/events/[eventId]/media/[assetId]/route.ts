import { deleteMedia, handlePlatform } from "../../../../../../lib/platform";

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string; assetId: string }> }) {
  const { eventId, assetId } = await context.params;
  return handlePlatform(() => deleteMedia(request, eventId, assetId));
}
