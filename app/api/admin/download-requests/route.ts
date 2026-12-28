import { handlePlatform, staffDownloadRequests } from "../../../lib/platform";

export async function GET(request: Request) {
  return handlePlatform(request, () => staffDownloadRequests(request));
}