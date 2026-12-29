import { portfolioCategories } from "../../content/site";
import { marketingServicePages } from "./service-pages-content";

export const PUBLIC_STATIC_PATHS = [
  "/",
  "/about",
  "/contact",
  "/packages-and-services",
  "/privacy-policy",
  "/terms-and-conditions",
  "/cancellation-refund-policy",
  "/client-consent",
  ...marketingServicePages.map((page) => page.path),
  ...portfolioCategories.map((category) => `/portfolio/${category.slug}`),
] as const;