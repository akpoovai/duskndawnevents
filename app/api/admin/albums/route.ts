import { handlePlatform, readJson } from "../../../lib/platform";
import { albumDashboardSummary, createAlbumProject, listAlbumProjects } from "../../../lib/studio/album-projects";
import type { AlbumProductionStatus, AlbumReviewStatus } from "../../../lib/studio/album-projects";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const params = new URL(request.url).searchParams;
    if (params.get("summary") === "1") return albumDashboardSummary();
    const filters = {
      clientId: params.get("clientId") ?? undefined,
      eventId: params.get("eventId") ?? undefined,
      reviewStatus: (params.get("reviewStatus") as AlbumReviewStatus) || undefined,
      productionStatus: (params.get("productionStatus") as AlbumProductionStatus) || undefined,
      q: params.get("q") ?? undefined,
    };
    return listAlbumProjects(filters);
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return createAlbumProject((await readJson(request)) as Record<string, unknown>);
  });
}