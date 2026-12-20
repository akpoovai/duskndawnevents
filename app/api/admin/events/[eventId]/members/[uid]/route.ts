import { handlePlatform, readJson } from "../../../../../../lib/platform";
import { assignEventMember, removeEventMember } from "../../../../../../lib/studio/event-members";

export async function PUT(request: Request, context: { params: Promise<{ eventId: string; uid: string }> }) {
  const { eventId, uid } = await context.params;
  return handlePlatform(async () => assignEventMember(request, eventId, uid, await readJson(request)));
}

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string; uid: string }> }) {
  const { eventId, uid } = await context.params;
  return handlePlatform(() => removeEventMember(request, eventId, uid));
}
