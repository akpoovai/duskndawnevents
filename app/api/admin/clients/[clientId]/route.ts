import { getClient, handlePlatform, readJson, updateClient } from "../../../../lib/platform";

export async function GET(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(() => getClient(request, clientId));
}

export async function PATCH(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(async () => updateClient(request, clientId, await readJson(request)));
}
