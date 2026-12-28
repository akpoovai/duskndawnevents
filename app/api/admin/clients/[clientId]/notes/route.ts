import { handlePlatform, readJson } from "../../../../../lib/platform";
import { createStaffNote, listStaffNotes } from "../../../../../lib/studio/client-staff-notes";

export async function GET(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, () => listStaffNotes(request, clientId));
}

export async function POST(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, async () => createStaffNote(request, clientId, await readJson(request)));
}