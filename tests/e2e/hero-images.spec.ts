import { expect, test, type Page } from "@playwright/test";

function requestedWidth(src: string) {
  return new URL(src, "http://127.0.0.1:3100").searchParams.get("w");
}

function heroFile(src: string) {
  const parsed = new URL(src, "http://127.0.0.1:3100");
  if (parsed.pathname === "/_next/image") return decodeURIComponent(parsed.searchParams.get("url") || "");
  return parsed.pathname;
}

async function heroImages(page: Page) {
  return page.locator(".hero-image").evaluateAll((nodes) =>
    nodes.map((node) => {
      const image = node as HTMLImageElement;
      return {
        sizes: image.getAttribute("sizes"),
        currentSrc: image.currentSrc || image.src,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        clientWidth: image.clientWidth,
        clientHeight: image.clientHeight,
        objectFit: getComputedStyle(image).objectFit,
        objectPosition: getComputedStyle(image).objectPosition,
      };
    }),
  );
}

async function collectHeroTraffic(page: Page) {
  const optimized: Array<{ file: string; width: string | null; bytes: number }> = [];
  const originals: string[] = [];
  page.on("response", async (response) => {
    const url = response.url();
    if (url.includes("/images/client-hero/") && !url.includes("/_next/image")) {
      originals.push(url);
      return;
    }
    if (!url.includes("/_next/image") || !url.includes("client-hero")) return;
    const parsed = new URL(url);
    let bytes = 0;
    try {
      bytes = (await response.body()).length;
    } catch {
      bytes = 0;
    }
    optimized.push({
      file: decodeURIComponent(parsed.searchParams.get("url") || ""),
      width: parsed.searchParams.get("w"),
      bytes,
    });
  });
  return { optimized, originals };
}

async function expectActiveHero(page: Page, file: string, width: { min: number; max: number } | string) {
  const active = page.locator(".slide.is-active .hero-image");
  await expect(active).toBeVisible();
  await expect.poll(async () => active.evaluate((node: HTMLImageElement) => node.currentSrc || node.src)).toContain("/_next/image");
  const src = await active.evaluate((node: HTMLImageElement) => node.currentSrc || node.src);
  expect(heroFile(src)).toContain(file);
  expect(requestedWidth(src)).not.toBe("3840");
  if (typeof width === "string") expect(requestedWidth(src)).toBe(width);
  else {
    expect(Number(requestedWidth(src))).toBeGreaterThanOrEqual(width.min);
    expect(Number(requestedWidth(src))).toBeLessThanOrEqual(width.max);
  }
  const image = await active.evaluate((node: HTMLImageElement) => ({
    sizes: node.getAttribute("sizes"),
    naturalWidth: node.naturalWidth,
    objectFit: getComputedStyle(node).objectFit,
    clientWidth: node.clientWidth,
  }));
  expect(image.sizes).toBe("100vw");
  expect(image.objectFit).toBe("cover");
  expect(image.naturalWidth).toBeGreaterThan(0);
  return image;
}

test("homepage hero requests a viewport-sized image on a high-DPI phone", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    baseURL: "http://127.0.0.1:3100",
  });
  const page = await context.newPage();
  try {
    const traffic = await collectHeroTraffic(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Every Love Has a Story." })).toBeVisible();
    const first = await expectActiveHero(page, "hero-couple-beach.webp", { min: 1080, max: 1200 });
    expect(first.clientWidth).toBe(390);

    await expect.poll(() => traffic.optimized.some((item) => item.file.includes("hero-couple-beach.webp"))).toBe(true);
    expect(traffic.optimized.every((item) => item.width !== "3840")).toBe(true);
    expect(traffic.originals).toEqual([]);
    expect(traffic.optimized.some((item) => item.file.includes("Hero-3.jpg"))).toBe(false);
    expect(traffic.optimized.some((item) => item.file.includes("Hero-4.jpg"))).toBe(false);

    const files = ["Hero-2.jpg", "Hero-3.jpg", "Hero-4.jpg", "hero-couple-beach.webp"];
    for (const file of files) {
      await page.getByRole("button", { name: "Next photograph" }).click();
      const image = await expectActiveHero(page, file, { min: 1080, max: 1200 });
      expect(image.clientWidth).toBe(390);
    }
    expect(traffic.originals).toEqual([]);
  } finally {
    await context.close();
  }
});

test("homepage hero keeps desktop image quality at 1280 px", async ({ page }) => {
  const traffic = await collectHeroTraffic(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Every Love Has a Story." })).toBeVisible();
  const first = await expectActiveHero(page, "hero-couple-beach.webp", "1920");
  expect(first.clientWidth).toBe(1280);

  await expect.poll(() => traffic.optimized.some((item) => item.file.includes("hero-couple-beach.webp"))).toBe(true);
  expect(traffic.optimized.filter((item) => item.file.includes("hero-couple-beach.webp")).every((item) => item.width === "1920")).toBe(true);
  expect(traffic.originals).toEqual([]);
  expect(traffic.optimized.some((item) => item.file.includes("Hero-3.jpg"))).toBe(false);
  expect(traffic.optimized.some((item) => item.file.includes("Hero-4.jpg"))).toBe(false);

  const files = ["Hero-2.jpg", "Hero-3.jpg", "Hero-4.jpg", "hero-couple-beach.webp"];
  for (const file of files) {
    await page.getByRole("button", { name: "Next photograph" }).click();
    const image = await expectActiveHero(page, file, "1920");
    expect(image.clientWidth).toBe(1280);
  }

  const images = await heroImages(page);
  expect(images.length).toBeGreaterThanOrEqual(1);
  for (const image of images) {
    expect(image.sizes).toBe("100vw");
    expect(requestedWidth(image.currentSrc)).toBe("1920");
    expect(image.objectFit).toBe("cover");
  }
  expect(traffic.originals).toEqual([]);
});

test("the original hero photographs remain available unchanged", async ({ request }) => {
  const files = ["Hero-1.jpg", "Hero-2.jpg", "Hero-3.jpg", "Hero-4.jpg"];
  for (const file of files) {
    const response = await request.get(`/images/client-hero/${file}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/jpeg");
    expect(Number(response.headers()["content-length"])).toBeGreaterThan(1_000_000);
  }

  const beach = await request.get("/images/client-hero/hero-couple-beach.webp");
  expect(beach.status()).toBe(200);
  expect(Number(beach.headers()["content-length"])).toBeGreaterThan(1_000_000);
});
