import { handlePlatform, mediaUrl } from "../../../lib/platform";

export async function GET(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  const download = new URL(request.url).searchParams.get("download") === "1";
  return handlePlatform(() => mediaUrl(request, assetId, download));
}
