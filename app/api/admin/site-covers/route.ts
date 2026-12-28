import { handlePlatform, readJson } from "../../../lib/platform";
import { completeCoverUpload, listCoverSectionsForStaff, presignCoverUpload } from "../../../lib/studio/site-covers";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return listCoverSectionsForStaff();
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const body = (await readJson(request)) as Record<string, unknown>;
    const action = String(body.action ?? "presign");
    const sectionId = String(body.sectionId ?? "");
    if (action === "complete") {
      return completeCoverUpload(sectionId, String(body.key ?? ""));
    }
    return presignCoverUpload(sectionId, String(body.contentType ?? ""), Number(body.size ?? 0));
  });
}
