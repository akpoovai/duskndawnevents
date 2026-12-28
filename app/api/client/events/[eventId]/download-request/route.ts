import { clientEvent, handlePlatform } from "../../../../../lib/platform";
import { clientRequestDownload } from "../../../../../lib/studio/gallery-management";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const { session } = await clientEvent(request, eventId);
    return clientRequestDownload(request, eventId, session.uid);
  });
}