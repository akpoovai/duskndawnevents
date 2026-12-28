import { handlePlatform, readJson } from "../../../lib/platform";
import { createAdminReminder, listAdminReminders } from "../../../lib/studio/admin-reminders";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const month = new URL(request.url).searchParams.get("month") ?? undefined;
    return listAdminReminders(month ?? undefined);
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return createAdminReminder((await readJson(request)) as Record<string, unknown>);
  });
}