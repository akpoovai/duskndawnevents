import { handlePlatform, readJson } from "../../../../../lib/platform";
import {
  reopenAlbumApproval,
  sendAlbumForClientReview,
  updateProductionStatus,
} from "../../../../../lib/studio/album-projects";
import type { AlbumProductionStatus } from "../../../../../lib/studio/album-projects";
import { requireStaffSession } from "../../../../../lib/studio/session";

export async function POST(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(async () => {
    await requireStaffSession(request);
    const body = (await readJson(request)) as { action?: unknown; reason?: unknown; productionStatus?: unknown };
    const action = String(body.action ?? "");
    if (action === "send_for_review") return sendAlbumForClientReview(albumId);
    if (action === "reopen") return reopenAlbumApproval(albumId, String(body.reason ?? ""));
    if (action === "production") {
      return updateProductionStatus(albumId, String(body.productionStatus ?? "") as AlbumProductionStatus);
    }
    throw new Error("Unknown action.");
  });
}