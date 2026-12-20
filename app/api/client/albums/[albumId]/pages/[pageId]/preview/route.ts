import { platformErrorResponse } from "../../../../../../../lib/platform";
import { albumPagePreview } from "../../../../../../../lib/studio/album-preview";

export async function GET(request: Request, context: { params: Promise<{ albumId: string; pageId: string }> }) {
  const { albumId, pageId } = await context.params;
  try {
    return await albumPagePreview(request, albumId, pageId, "client");
  } catch (error) {
    return platformErrorResponse(error);
  }
}
