import { handlePlatform, readJson } from "../../../../../lib/platform";
import { permanentlyDeleteClient } from "../../../../../lib/studio/permanent-delete";

export async function DELETE(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, async () => permanentlyDeleteClient(request, clientId, await readJson(request)));
}