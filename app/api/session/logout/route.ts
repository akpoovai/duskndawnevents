import { handlePlatform } from "../../../lib/platform";
import { revokeAuthenticatedSession } from "../../../lib/studio/revoke-session";

export async function POST(request: Request) {
  return handlePlatform(request, () => revokeAuthenticatedSession(request));
}
