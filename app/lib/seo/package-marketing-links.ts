/** Maps packages grid slugs to public SEO service URLs. */
export const PACKAGE_SLUG_TO_MARKETING_PATH: Record<string, string> = {
  "wedding-photography": "/wedding-photography",
  "candid-photography": "/candid-photography",
  "wedding-cinematography": "/wedding-videography",
  "pre-wedding-photography": "/pre-wedding-photography",
  "engagement-photography": "/engagement-photography",
  "special-events": "/event-photography",
  "reception-coverage": "/event-photography",
};

export function marketingPathForPackageSlug(slug: string) {
  return PACKAGE_SLUG_TO_MARKETING_PATH[slug];
}