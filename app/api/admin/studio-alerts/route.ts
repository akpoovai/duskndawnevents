import { handlePlatform } from "../../../lib/platform";
import { studioSelectionAlerts } from "../../../lib/studio/studio-alerts";

export async function GET(request: Request) {
  return handlePlatform(request, () => studioSelectionAlerts(request));
}