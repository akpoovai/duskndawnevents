import { handlePlatform } from "../../../../lib/platform";
import { markNotificationRead } from "../../../../lib/studio/admin-notifications";
import { requireStaffSession } from "../../../../lib/studio/session";

export async function PATCH(request: Request, context: { params: Promise<{ notificationId: string }> }) {
  const { notificationId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return markNotificationRead(notificationId);
  });
}