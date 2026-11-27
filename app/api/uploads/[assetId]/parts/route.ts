import { handleUpload, presignUploadParts, readJson } from "../../../../lib/uploads";

export async function POST(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  return handleUpload(async () => presignUploadParts(request, assetId, await readJson(request)));
}
