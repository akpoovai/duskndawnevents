import { clientHome, handlePlatform } from "../../../lib/platform";

export async function GET(request: Request) {
  return handlePlatform(request, () => clientHome(request));
}
