import { clientGallery, handlePlatform } from "../../../../lib/platform";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  const subGalleryId = new URL(request.url).searchParams.get("subGalleryId") ?? undefined;
  return handlePlatform(request, () => clientGallery(request, eventId, subGalleryId || undefined));
}
