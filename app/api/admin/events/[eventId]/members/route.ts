import { handlePlatform } from "../../../../../lib/platform";
import { listEventMembers } from "../../../../../lib/studio/event-members";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, () => listEventMembers(request, eventId));
}
