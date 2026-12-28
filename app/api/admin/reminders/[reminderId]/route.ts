import { handlePlatform, readJson } from "../../../../lib/platform";
import { deleteAdminReminder, getAdminReminder, updateAdminReminder } from "../../../../lib/studio/admin-reminders";
import { requireStaffSession } from "../../../../lib/studio/session";

export async function GET(request: Request, context: { params: Promise<{ reminderId: string }> }) {
  const { reminderId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return getAdminReminder(reminderId);
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ reminderId: string }> }) {
  const { reminderId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return updateAdminReminder(reminderId, (await readJson(request)) as Record<string, unknown>);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ reminderId: string }> }) {
  const { reminderId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return deleteAdminReminder(reminderId);
  });
}