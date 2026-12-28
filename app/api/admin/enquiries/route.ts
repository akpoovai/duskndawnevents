import { handlePlatform } from "../../../lib/platform";
import { listEnquiries } from "../../../lib/studio/enquiries";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const url = new URL(request.url);
    const statusRaw = url.searchParams.get("status");
    const status = statusRaw && statusRaw !== "all" ? statusRaw : undefined;
    const search = url.searchParams.get("q") ?? undefined;
    return listEnquiries(status, search || undefined);
  });
}