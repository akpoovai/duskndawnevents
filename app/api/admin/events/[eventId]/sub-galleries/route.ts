import { createSubGallery, listSubGalleries } from "../../../../../lib/studio/sub-galleries";
import { PlatformError } from "../../../../../lib/platform";
import { handlePlatform, ownedEvent, readJson } from "../../../../../lib/studio/route-helpers";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    return listSubGalleries(eventId);
  });
}

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    const body = await readJson(request);
    const record = body as { name?: unknown; date?: unknown };
    try {
      return await createSubGallery(eventId, String(record.name ?? ""), String(record.date ?? "") || undefined);
    } catch (error) {
      if (error instanceof Error) throw new PlatformError(error.message.includes("already exists") ? 409 : 400, error.message);
      throw error;
    }
  });
}