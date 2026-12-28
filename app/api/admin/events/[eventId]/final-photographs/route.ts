import { handlePlatform, ownedEvent, requireStaff } from "../../../../../lib/platform";
import { listFinalPhotographs } from "../../../../../lib/studio/final-photographs";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaff(request);
    await ownedEvent(request, eventId);
    return listFinalPhotographs(eventId);
  });
}
