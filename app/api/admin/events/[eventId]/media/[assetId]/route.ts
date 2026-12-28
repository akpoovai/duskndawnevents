import { deleteMedia, handlePlatform, moveMediaAsset, readJson } from "../../../../../../lib/platform";

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string; assetId: string }> }) {
  const { eventId, assetId } = await context.params;
  const force = new URL(request.url).searchParams.get("force") === "1";
  return handlePlatform(request, () => deleteMedia(request, eventId, assetId, force));
}

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string; assetId: string }> }) {
  const { eventId, assetId } = await context.params;
  return handlePlatform(request, async () => {
    const body = await readJson(request);
    return moveMediaAsset(request, eventId, assetId, String((body as { subGalleryId?: unknown }).subGalleryId ?? "main"));
  });
}