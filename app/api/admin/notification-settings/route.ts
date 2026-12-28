import { handlePlatform, readJson } from "../../../lib/platform";
import { getNotificationSettingsForStaff, updateNotificationSettings } from "../../../lib/studio/notification-settings";

export async function GET(request: Request) {
  return handlePlatform(request, () => getNotificationSettingsForStaff(request));
}

export async function PATCH(request: Request) {
  return handlePlatform(request, async () => {
    const body = await readJson(request);
    return updateNotificationSettings(request, body);
  });
}