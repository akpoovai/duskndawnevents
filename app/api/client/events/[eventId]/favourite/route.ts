import { handlePlatform, readJson, toggleFavourite } from "../../../../../lib/platform";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => toggleFavourite(request, eventId, await readJson(request)));
}