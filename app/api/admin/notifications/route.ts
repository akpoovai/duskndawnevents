import { handlePlatform } from "../../../lib/platform";
import {
  listAdminNotifications,
  markAllNotificationsRead,
  processDueReminders,
  unreadNotificationCount,
} from "../../../lib/studio/admin-notifications";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    await processDueReminders();
    const [items, unread] = await Promise.all([listAdminNotifications(), unreadNotificationCount()]);
    return { items, unread };
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    await processDueReminders();
    return markAllNotificationsRead();
  });
}