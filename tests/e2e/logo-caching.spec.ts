import { expect, test } from "@playwright/test";

test("public pages request the optimised logo rather than the original PNG", async ({ page }) => {
  const logoRequests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/images/l/")) logoRequests.push(url);
  });

  await page.goto("/");
  const headerLogo = page.locator(".logo img");
  await expect(headerLogo).toBeVisible();
  await expect(headerLogo).toHaveAttribute("src", "/images/l/logo-1920.png");
  const headerNatural = await headerLogo.evaluate((node: HTMLImageElement) => ({
    width: node.naturalWidth,
    height: node.naturalHeight,
  }));
  expect(headerNatural).toEqual({ width: 1920, height: 1280 });

  await page.goto("/contact");
  const contactHeaderLogo = page.locator(".logo img");
  await expect(contactHeaderLogo).toBeVisible();
  await expect(contactHeaderLogo).toHaveAttribute("src", "/images/l/logo-1920.png");
  await expect(page.locator(".reach-logo")).toHaveCount(0);
  expect(logoRequests.some((url) => url.includes("white%20logo.png") || url.includes("white logo.png"))).toBe(false);
  expect(logoRequests.some((url) => url.includes("/images/l/logo-1920.png"))).toBe(true);
});

test("the versioned logo is cached immutably and replaceable images revalidate", async ({ request }) => {
  const logo = await request.get("/images/l/logo-1920.png");
  expect(logo.status()).toBe(200);
  expect(logo.headers()["content-type"]).toContain("image/png");
  expect(logo.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect(Number(logo.headers()["content-length"])).toBeLessThan(181282);

  const original = await request.get("/images/l/white%20logo.png");
  expect(original.status()).toBe(200);
  expect(original.headers()["content-type"]).toContain("image/png");
  expect(Number(original.headers()["content-length"])).toBe(181282);
  expect(original.headers()["cache-control"]).toBe("public, max-age=0, must-revalidate");
  expect(original.headers()["cache-control"]).not.toContain("immutable");

  const hero = await request.get("/images/client-hero/Hero-1.jpg");
  expect(hero.status()).toBe(200);
  expect(hero.headers()["content-type"]).toContain("image/jpeg");
  expect(Number(hero.headers()["content-length"])).toBe(12871445);
  expect(hero.headers()["cache-control"]).toBe("public, max-age=0, must-revalidate");
  expect(hero.headers()["cache-control"]).not.toContain("immutable");
});

test("an updated replaceable image is not marked immutable", async ({ request }) => {
  const first = await request.get("/images/client-hero/Hero-1.jpg");
  const second = await request.get("/images/client-hero/Hero-1.jpg", {
    headers: { "If-None-Match": first.headers().etag ?? "" },
  });
  expect([200, 304]).toContain(second.status());
  expect(first.headers()["cache-control"]).toContain("must-revalidate");
  expect(first.headers()["etag"]).toBeTruthy();
});
