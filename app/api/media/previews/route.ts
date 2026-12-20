import { platformErrorResponse } from "../../../lib/platform";
import { mediaPreviewBatch } from "../../../lib/studio/media-preview";

export async function POST(request: Request) {
  try {
    return await mediaPreviewBatch(request);
  } catch (error) {
    return platformErrorResponse(error);
  }
}
