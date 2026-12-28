import { handlePlatform, ownedEvent, requireStaff } from "../../../../../../lib/platform";
import { includeFinalPhotograph, removeFinalPhotograph } from "../../../../../../lib/studio/final-photographs";

export async function POST(request: Request, context: { params: Promise<{ eventId: string; assetId: string }> }) {
  const { eventId, assetId } = await context.params;
  return handlePlatform(request, async () => {
    const session = await requireStaff(request);
    await ownedEvent(request, eventId);
    return includeFinalPhotograph(eventId, assetId, session.uid);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string; assetId: string }> }) {
  const { eventId, assetId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaff(request);
    await ownedEvent(request, eventId);
    return removeFinalPhotograph(eventId, assetId);
  });
}
