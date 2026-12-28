import { handlePlatform, PlatformError, readJson } from "../../../../lib/platform";
import {
  clientFinalAlbumApproval,
  clientPageAction,
  getAlbumWithPages,
  requireClientAlbum,
} from "../../../../lib/studio/album-projects";
import { requireClientSession } from "../../../../lib/studio/session";

export async function GET(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(request, async () => {
    const session = await requireClientSession(request);
    await requireClientAlbum(albumId, session.uid);
    return getAlbumWithPages(albumId, { viewer: true });
  });
}

export async function POST(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(request, async () => {
    const session = await requireClientSession(request);
    const body = (await readJson(request)) as { action?: unknown; pageId?: unknown; comment?: unknown };
    const action = String(body.action ?? "");
    if (action === "final_approval") return clientFinalAlbumApproval(albumId, session.uid);
    if (action === "approve" || action === "request_changes") {
      return clientPageAction(albumId, session.uid, String(body.pageId ?? ""), action, String(body.comment ?? ""));
    }
    throw new PlatformError(400, "Unknown action.");
  });
}