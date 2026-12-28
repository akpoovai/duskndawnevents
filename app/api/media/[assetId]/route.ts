import { handlePlatform, mediaUrl, platformErrorResponse } from "../../../lib/platform";
import { mediaPreview } from "../../../lib/studio/media-preview";
import { mediaPoster } from "../../../lib/studio/video-poster";

export async function GET(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  const params = new URL(request.url).searchParams;
  if (params.get("poster") === "1") {
    try {
      return await mediaPoster(request, assetId);
    } catch (error) {
      return platformErrorResponse(error);
    }
  }
  if (params.get("preview") === "1") {
    try {
      return await mediaPreview(request, assetId);
    } catch (error) {
      return platformErrorResponse(error);
    }
  }
  const download = params.get("download") === "1";
  return handlePlatform(request, () => mediaUrl(request, assetId, download));
}
