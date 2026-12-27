import { platformErrorResponse } from "../../../lib/platform";
import { readPublicCover } from "../../../lib/studio/site-covers";

export async function GET(_request: Request, context: { params: Promise<{ sectionId: string }> }) {
  try {
    const { sectionId } = await context.params;
    const cover = await readPublicCover(sectionId);
    return new Response(cover.body, {
      headers: {
        "content-type": cover.contentType,
        "cache-control": "public, max-age=0, must-revalidate",
      },
    });
  } catch (error) {
    return platformErrorResponse(error);
  }
}
