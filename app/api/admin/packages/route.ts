import { handlePlatform, readJson } from "../../../lib/platform";
import { listPackages, savePackage } from "../../../lib/studio/packages";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return listPackages(new URL(request.url).searchParams.get("archived") === "1");
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const body = await readJson(request);
    return savePackage(null, body as Record<string, unknown>);
  });
}