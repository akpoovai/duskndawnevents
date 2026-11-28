import { handlePlatform } from "../../../lib/platform";
import { listManageClients } from "../../../lib/studio/manage-clients";

export async function GET(request: Request) {
  return handlePlatform(() => listManageClients(request));
}