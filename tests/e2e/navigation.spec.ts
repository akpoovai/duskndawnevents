import { expect, test, type Page } from "@playwright/test";

const categories = [
  ["/portfolio/pre-post-wedding", "Before the Forever"],
  ["/portfolio/wedding", "The Wedding Collection"],
  ["/portfolio/bride", "Her Moments"],
  ["/portfolio/groom", "His Story"],
  ["/portfolio/couple", "Together, Always"],
] as const;

function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (text.includes("favicon") || text.includes("Failed to load resource")) return;
    problems.push(text);
  });
  return problems;
}

async function open(page: Page, path: string, heading: string | RegExp) {
  const problems = watch(page);
  const response = await page.goto(path);
  expect(response?.status(), path).toBeLessThan(400);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  expect(problems, problems.join("\n")).toEqual([]);
}

test("public pages load and the main navigation reaches them", async ({ page }) => {
  const problems = watch(page);
  await open(page, "/", "Every Love Has a Story.");
  await page.locator(".desktop-nav").getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1, name: "About Us" })).toBeVisible();

  await page.locator(".desktop-nav").getByRole("link", { name: "Packages & Services", exact: true }).click();
  await expect(page).toHaveURL(/\/packages-and-services$/);
  await expect(page.getByRole("heading", { level: 1, name: "Packages & Services" })).toBeVisible();

  await page.locator(".desktop-nav").getByRole("link", { name: "Contact", exact: true }).click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole("heading", { level: 1, name: "Let's Create Something Timeless." })).toBeVisible();

  await page.locator("footer").getByRole("link", { name: "Privacy Policy" }).click();
  await expect(page).toHaveURL(/\/privacy-policy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();

  await page.locator("footer").getByRole("link", { name: "Terms & Conditions" }).click();
  await expect(page).toHaveURL(/\/terms-and-conditions$/);
  await expect(page.getByRole("heading", { level: 1, name: "Terms & Conditions" })).toBeVisible();

  await page.locator("footer").getByRole("link", { name: "Cancellation & Refund Policy" }).click();
  await expect(page).toHaveURL(/\/cancellation-refund-policy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Cancellation & Refund Policy" })).toBeVisible();

  await page.locator("footer").getByRole("link", { name: "Client Consent" }).click();
  await expect(page).toHaveURL(/\/client-consent$/);
  await expect(page.getByRole("heading", { level: 1, name: "Client Consent & Media Usage" })).toBeVisible();

  await page.locator("footer").getByRole("link", { name: "Client Login" }).click();
  await expect(page).toHaveURL(/\/client\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dusk & Dawn Events" })).toBeVisible();
  await expect(page.getByRole("button", { name: "VIEW YOUR GALLERY" })).toBeVisible();

  await page.goto("/");
  await page.locator("footer").getByRole("link", { name: "Admin Login" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dusk & Dawn Events" })).toBeVisible();
  expect(problems, problems.join("\n")).toEqual([]);
});

test("portfolio categories and the portfolio redirect load", async ({ page }) => {
  const problems = watch(page);
  const response = await page.goto("/portfolio");
  expect(response?.status()).toBeLessThan(400);
  await expect(page).toHaveURL(/\/portfolio\/pre-post-wedding$/);
  await expect(page.getByRole("heading", { level: 1, name: "Before the Forever" })).toBeVisible();

  await page.locator(".desktop-nav").getByRole("button", { name: "Portfolio" }).hover();
  await page.locator(".desktop-nav").getByRole("link", { name: "Wedding", exact: true }).click();
  await expect(page).toHaveURL(/\/portfolio\/wedding$/);
  await expect(page.getByRole("heading", { level: 1, name: "The Wedding Collection" })).toBeVisible();

  for (const [path, heading] of categories) {
    await open(page, path, heading);
  }
  expect(problems, problems.join("\n")).toEqual([]);
});
