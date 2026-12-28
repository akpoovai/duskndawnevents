import { ForbiddenError } from "../../../../../lib/auth-server";
import { handlePlatform, PlatformError, readJson } from "../../../../../lib/platform";
import {
  reopenAlbumApproval,
  sendAlbumForClientReview,
  updateProductionStatus,
} from "../../../../../lib/studio/album-projects";
import type { AlbumProductionStatus } from "../../../../../lib/studio/album-projects";
import { requireStaffSession } from "../../../../../lib/studio/session";

export async function POST(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(request, async () => {
    const session = await requireStaffSession(request);
    const body = (await readJson(request)) as { action?: unknown; reason?: unknown; productionStatus?: unknown };
    const action = String(body.action ?? "");
    if (action === "send_for_review") return sendAlbumForClientReview(albumId);
    if (action === "reopen") {
      if (session.role !== "owner") throw new ForbiddenError("Owner access is required.");
      return reopenAlbumApproval(albumId, String(body.reason ?? ""), session.uid);
    }
    if (action === "production") {
      return updateProductionStatus(albumId, String(body.productionStatus ?? "") as AlbumProductionStatus, session.uid);
    }
    throw new PlatformError(400, "Unknown action.");
  });
}