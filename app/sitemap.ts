import type { MetadataRoute } from "next";
import { SITE_URL } from "./lib/seo/site-config";
import { PUBLIC_STATIC_PATHS } from "./lib/seo/sitemap-routes";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PUBLIC_STATIC_PATHS.map((path) => ({
    url: path === "/" ? SITE_URL : `${SITE_URL}${path}`,
    lastModified: now,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : path.startsWith("/portfolio/") ? 0.7 : 0.8,
  }));
}