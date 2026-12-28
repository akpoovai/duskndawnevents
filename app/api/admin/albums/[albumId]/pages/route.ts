import { handlePlatform, readJson } from "../../../../../lib/platform";
import {
  completeAlbumPageUpload,
  getAlbumWithPages,
  presignAlbumPageUpload,
  reorderAlbumPages,
} from "../../../../../lib/studio/album-projects";
import { requireStaffSession } from "../../../../../lib/studio/session";

export async function GET(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return (await getAlbumWithPages(albumId, { viewer: true })).pages;
  });
}

export async function POST(request: Request, context: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const body = (await readJson(request)) as Record<string, unknown>;
    const action = String(body.action ?? "presign");
    if (action === "reorder") return reorderAlbumPages(albumId, (body.pageIds as string[]) ?? []);
    if (action === "complete") {
      return completeAlbumPageUpload(albumId, {
        pageId: String(body.pageId ?? ""),
        key: String(body.key ?? ""),
        filename: String(body.filename ?? "page.jpg"),
        contentType: String(body.contentType ?? "image/jpeg"),
        revision: Number(body.revision ?? 1),
        replacePageId: body.replacePageId ? String(body.replacePageId) : undefined,
      });
    }
    return presignAlbumPageUpload(
      albumId,
      String(body.filename ?? "page.jpg"),
      String(body.contentType ?? "image/jpeg"),
      Number(body.size ?? 0),
      body.replacePageId ? String(body.replacePageId) : undefined,
    );
  });
}