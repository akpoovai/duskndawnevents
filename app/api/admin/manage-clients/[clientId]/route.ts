import { handlePlatform } from "../../../../lib/platform";
import { getManageClient } from "../../../../lib/studio/manage-clients";

export async function GET(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, () => getManageClient(request, clientId));
}