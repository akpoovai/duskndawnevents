import { handlePlatform } from "../../../lib/platform";
import { listEnquiries } from "../../../lib/studio/enquiries";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(async () => {
    await requireStaffSession(request);
    const status = new URL(request.url).searchParams.get("status") ?? undefined;
    return listEnquiries(status ?? undefined);
  });
}