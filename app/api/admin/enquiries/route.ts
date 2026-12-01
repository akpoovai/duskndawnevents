import { handlePlatform } from "../../../lib/platform";
import { listEnquiries } from "../../../lib/studio/enquiries";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(async () => {
    await requireStaffSession(request);
    const url = new URL(request.url);
    const status = url.searchParams.get("status") ?? undefined;
    const search = url.searchParams.get("q") ?? undefined;
    return listEnquiries(status || undefined, search || undefined);
  });
}