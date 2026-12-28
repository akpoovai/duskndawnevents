import { handlePlatform, readJson } from "../../../../lib/platform";
import { deleteClientRecord, getClientRecord, updateClientRecord } from "../../../../lib/studio/client-records";

export async function GET(request: Request, context: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await context.params;
  return handlePlatform(request, () => getClientRecord(request, recordId));
}

export async function PATCH(request: Request, context: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await context.params;
  return handlePlatform(request, async () => updateClientRecord(request, recordId, await readJson(request)));
}

export async function DELETE(request: Request, context: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await context.params;
  return handlePlatform(request, () => deleteClientRecord(request, recordId));
}