import { handlePlatform, readJson } from "../../../../lib/platform";
import { getAlbumWithPages, updateAlbumProject } from "../../../../lib/studio/album-projects";
import { requireStaffSession } from "../../../../lib/studio/session";

export async function GET(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(async () => {
    await requireStaffSession(request);
    return getAlbumWithPages(albumId, { signedUrls: true });
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(async () => {
    await requireStaffSession(request);
    return updateAlbumProject(albumId, (await readJson(request)) as Record<string, unknown>);
  });
}