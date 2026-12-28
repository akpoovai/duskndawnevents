import { handlePlatform, readJson } from "../../../../../lib/platform";
import { updateManageClientStatus } from "../../../../../lib/studio/manage-clients";

export async function PATCH(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, async () => updateManageClientStatus(request, clientId, await readJson(request)));
}