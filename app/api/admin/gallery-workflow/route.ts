import { createClientWithGallery, ensureClientGalleryEvent, handlePlatform, readJson } from "../../../lib/platform";

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    const body = await readJson(request);
    const record = body as { clientId?: unknown };
    if (typeof record.clientId === "string" && record.clientId.trim()) {
      return ensureClientGalleryEvent(request, record.clientId.trim());
    }
    return createClientWithGallery(request, body);
  });
}