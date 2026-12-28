import { archiveEvent, handlePlatform, readJson } from "../../../../../lib/platform";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const body = await readJson(request);
    return archiveEvent(request, eventId, (body as { archived?: unknown }).archived !== false);
  });
}