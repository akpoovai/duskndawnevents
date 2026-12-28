import { handlePlatform } from "../../../lib/platform";
import {
  listClientPortalNotifications,
  markAllClientNotificationsRead,
  unreadClientPortalCount,
} from "../../../lib/studio/client-portal-notifications";
import { requireClientSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    const session = await requireClientSession(request);
    const [items, unread] = await Promise.all([
      listClientPortalNotifications(session.uid),
      unreadClientPortalCount(session.uid),
    ]);
    return { items, unread };
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    const session = await requireClientSession(request);
    const count = await markAllClientNotificationsRead(session.uid);
    return { updated: count };
  });
}