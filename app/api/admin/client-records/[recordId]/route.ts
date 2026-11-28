import { handlePlatform, readJson } from "../../../../lib/platform";
import { updateClientRecord } from "../../../../lib/studio/client-records";

export async function PATCH(request: Request, context: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await context.params;
  return handlePlatform(async () => updateClientRecord(request, recordId, await readJson(request)));
}