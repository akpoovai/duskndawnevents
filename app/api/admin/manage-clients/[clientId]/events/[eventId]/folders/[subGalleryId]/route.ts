import { handlePlatform } from "../../../../../../../../lib/platform";
import { getManageFolderSelections } from "../../../../../../../../lib/studio/manage-clients";

export async function GET(
  request: Request,
  context: { params: Promise<{ clientId: string; eventId: string; subGalleryId: string }> },
) {
  const { eventId, subGalleryId } = await context.params;
  return handlePlatform(request, () => getManageFolderSelections(request, eventId, subGalleryId));
}