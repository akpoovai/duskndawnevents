import { createDownloadJob } from "../../../../../lib/studio/downloads";
import { clientDownloadPermitted, PlatformError } from "../../../../../lib/platform";
import { clientEvent, handlePlatform, readJson } from "../../../../../lib/studio/client-route-helpers";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const { session, event } = await clientEvent(request, eventId);
    if (!clientDownloadPermitted(event)) {
      throw new PlatformError(403, "Download permission has not been approved for this gallery.");
    }
    await readJson(request);
    return createDownloadJob({ eventId, clientId: session.uid });
  });
}