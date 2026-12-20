import { expect, test, type Page } from "@playwright/test";

async function openLightbox(page: Page, buttonName: string) {
  const originalRequests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/images/") && !url.includes("/_next/image") && /\.(jpe?g|png|webp)(\?|$)/i.test(url)) {
      originalRequests.push(url);
    }
  });
  await page.getByRole("button", { name: buttonName }).click();
  const image = page.locator(".works-lightbox img, .folio-lightbox img").first();
  await expect(image).toBeVisible();
  await expect.poll(async () => image.evaluate((node: HTMLImageElement) => node.currentSrc || node.src)).toContain("/_next/image");
  const currentSrc = await image.evaluate((node: HTMLImageElement) => node.currentSrc || node.src);
  const natural = await image.evaluate((node: HTMLImageElement) => ({
    width: node.naturalWidth,
    height: node.naturalHeight,
  }));
  return { currentSrc, natural, originalRequests };
}

test("homepage lightbox uses a resized image on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const result = await openLightbox(page, "View photograph: Bride in a gold saree and temple jewelry");
  expect(result.currentSrc).toContain("/_next/image");
  expect(result.currentSrc).not.toContain("/images/selected");
  expect(result.natural.width).toBeGreaterThan(0);
  expect(result.natural.width).toBeLessThan(5625);
  expect(result.natural.height).toBeLessThan(7030);
  expect(result.originalRequests.filter((url) => url.includes("a1.jpg"))).toEqual([]);
});

test("homepage lightbox uses a resized image on a high-DPI phone", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    baseURL: "http://127.0.0.1:3100",
  });
  const page = await context.newPage();
  try {
    await page.goto("/");
    const result = await openLightbox(page, "View photograph: Bride in a gold saree and temple jewelry");
    expect(result.currentSrc).toContain("/_next/image");
    expect(result.natural.width).toBeGreaterThan(0);
    expect(result.natural.width).toBeLessThan(5625);
    expect(result.originalRequests.filter((url) => url.includes("a1.jpg"))).toEqual([]);
  } finally {
    await context.close();
  }
});

test("portfolio lightbox uses a resized image rather than the original", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/portfolio/wedding");
  const result = await openLightbox(page, "View photograph: Bride and groom in wedding garlands, foreheads touching under warm lights");
  expect(result.currentSrc).toContain("/_next/image");
  expect(result.natural.width).toBeLessThan(5625);
  expect(result.originalRequests.filter((url) => url.includes("44.jpg"))).toEqual([]);
});

test("the original public photograph remains available unchanged", async ({ request }) => {
  const response = await request.get("/images/selected%20works%20img/a1.jpg");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/jpeg");
  expect(Number(response.headers()["content-length"])).toBe(15804069);
});
