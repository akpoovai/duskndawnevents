import { handlePlatform } from "../../../../../../lib/platform";
import { deleteAlbumPage } from "../../../../../../lib/studio/album-projects";
import { requireStaffSession } from "../../../../../../lib/studio/session";

export async function DELETE(request: Request, context: { params: Promise<{ albumId: string; pageId: string }> }) {
  const { albumId, pageId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return deleteAlbumPage(albumId, pageId);
  });
}