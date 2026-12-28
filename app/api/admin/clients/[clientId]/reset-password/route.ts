import { handlePlatform, resetClientPassword } from "../../../../../lib/platform";

export async function POST(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, () => resetClientPassword(request, clientId));
}