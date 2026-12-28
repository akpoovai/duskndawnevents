import { handlePlatform } from "../../../../lib/platform";
import { markClientNotificationRead } from "../../../../lib/studio/client-portal-notifications";
import { requireClientSession } from "../../../../lib/studio/session";

export async function PATCH(request: Request, context: { params: Promise<{ notificationId: string }> }) {
  const { notificationId } = await context.params;
  return handlePlatform(request, async () => {
    const session = await requireClientSession(request);
    return markClientNotificationRead(session.uid, notificationId);
  });
}