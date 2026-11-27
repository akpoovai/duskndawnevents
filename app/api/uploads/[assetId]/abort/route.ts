import { abortUpload, handleUpload } from "../../../../lib/uploads";

export async function POST(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  return handleUpload(async () => abortUpload(request, assetId));
}