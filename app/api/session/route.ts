import { currentSession, handlePlatform } from "../../lib/platform";

export async function GET(request: Request) {
  return handlePlatform(request, () => currentSession(request));
}
