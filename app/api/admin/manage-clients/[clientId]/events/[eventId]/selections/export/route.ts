import { platformErrorResponse } from "../../../../../../../../lib/platform";
import { exportSelectedPhotosZip } from "../../../../../../../../lib/studio/selection-export";

export async function GET(request: Request, context: { params: Promise<{ clientId: string; eventId: string }> }) {
  try {
    const { clientId, eventId } = await context.params;
    return await exportSelectedPhotosZip(request, clientId, eventId);
  } catch (error) {
    return platformErrorResponse(error);
  }
}