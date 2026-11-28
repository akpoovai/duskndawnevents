import { handlePlatform } from "../../../lib/platform";
import { listClientRecords } from "../../../lib/studio/client-records";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("q") ?? "";
  return handlePlatform(() => listClientRecords(request, search));
}