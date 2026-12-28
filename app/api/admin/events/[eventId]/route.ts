import { deleteEvent, getEvent, handlePlatform, readJson, unlockSelection, updateEvent } from "../../../../lib/platform";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, () => getEvent(request, eventId));
}

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => updateEvent(request, eventId, await readJson(request)));
}

export async function DELETE(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, () => deleteEvent(request, eventId));
}

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, () => unlockSelection(request, eventId));
}
