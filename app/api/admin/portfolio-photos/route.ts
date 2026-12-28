import { handlePlatform, readJson } from "../../../lib/platform";
import {
  completePortfolioUpload,
  deletePortfolioPhoto,
  listCategoryPhotosForStaff,
  listPortfolioCategoriesForStaff,
  presignPortfolioUpload,
} from "../../../lib/studio/portfolio-gallery";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const slug = new URL(request.url).searchParams.get("slug")?.trim() ?? "";
    if (!slug) return listPortfolioCategoriesForStaff();
    return listCategoryPhotosForStaff(slug);
  });
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const body = (await readJson(request)) as Record<string, unknown>;
    const action = String(body.action ?? "presign");
    const slug = String(body.slug ?? "").trim();
    if (action === "delete") {
      return deletePortfolioPhoto(slug, String(body.photoId ?? ""));
    }
    if (action === "complete") {
      return completePortfolioUpload(slug, String(body.key ?? ""), String(body.alt ?? ""));
    }
    return presignPortfolioUpload(slug, String(body.contentType ?? ""), Number(body.size ?? 0));
  });
}