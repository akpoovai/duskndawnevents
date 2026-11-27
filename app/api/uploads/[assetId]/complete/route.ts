import { UploadRequestError, completeUpload, handleUpload } from "../../../../lib/uploads";

export async function POST(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  return handleUpload(async () => {
    const text = await request.text();
    let body: unknown = {};
    if (text.trim()) {
      try {
        body = JSON.parse(text);
      } catch {
        throw new UploadRequestError(400, "Upload details are required.");
      }
    }
    return completeUpload(request, assetId, body);
  });
}
