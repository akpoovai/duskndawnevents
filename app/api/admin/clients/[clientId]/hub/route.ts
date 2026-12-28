import { handlePlatform } from "../../../../../lib/platform";
import { getClientHub } from "../../../../../lib/studio/client-hub";

export async function GET(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, () => getClientHub(request, clientId));
}