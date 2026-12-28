import { handlePlatform } from "../../../lib/platform";
import { listClientAlbums } from "../../../lib/studio/album-projects";
import { requireClientSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    const session = await requireClientSession(request);
    return listClientAlbums(session.uid);
  });
}