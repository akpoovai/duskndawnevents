import { handlePlatform, readJson } from "../../../../../../lib/platform";
import { deleteStaffNote, updateStaffNote } from "../../../../../../lib/studio/client-staff-notes";

export async function PATCH(request: Request, context: { params: Promise<{ clientId: string; noteId: string }> }) {
  const { clientId, noteId } = await context.params;
  return handlePlatform(request, async () => updateStaffNote(request, clientId, noteId, await readJson(request)));
}

export async function DELETE(request: Request, context: { params: Promise<{ clientId: string; noteId: string }> }) {
  const { clientId, noteId } = await context.params;
  return handlePlatform(request, () => deleteStaffNote(request, clientId, noteId));
}