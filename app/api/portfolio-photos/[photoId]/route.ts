import { PlatformError } from "../../../lib/platform";
import { readPublicPortfolioPhoto } from "../../../lib/studio/portfolio-gallery";

type RouteParams = { params: Promise<{ photoId: string }> };

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { photoId } = await params;
    const image = await readPublicPortfolioPhoto(photoId);
    return new Response(new Uint8Array(image.body), {
      status: 200,
      headers: {
        "content-type": image.contentType,
        "cache-control": "public, max-age=0, must-revalidate",
      },
    });
  } catch (error) {
    const status = error instanceof PlatformError ? error.status : 500;
    return new Response(null, { status });
  }
}