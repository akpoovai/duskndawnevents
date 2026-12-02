import { handlePlatform } from "../../../lib/platform";
import { clearClientRecords, listClientRecords } from "../../../lib/studio/client-records";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("q") ?? "";
  return handlePlatform(() => listClientRecords(request, search));
}

export async function DELETE(request: Request) {
  return handlePlatform(() => clearClientRecords(request));
}