import { handlePlatform } from "../../../lib/platform";
import { listManageClientsEnhanced } from "../../../lib/studio/gallery-management";

export async function GET(request: Request) {
  return handlePlatform(request, () => listManageClientsEnhanced(request));
}