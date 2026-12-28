import { archiveClient, handlePlatform, readJson } from "../../../../../lib/platform";

export async function POST(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, async () => {
    const body = await readJson(request);
    return archiveClient(request, clientId, (body as { archived?: unknown }).archived !== false);
  });
}