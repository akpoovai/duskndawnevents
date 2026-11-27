import { dashboard, handlePlatform } from "../../../lib/platform";

export async function GET(request: Request) {
  return handlePlatform(() => dashboard(request));
}
