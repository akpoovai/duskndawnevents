import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `upload-browser-owner-${stamp}@dusk-dawn-test.example`;
const clientEmail = `upload-browser-client-${stamp}@dusk-dawn-test.example`;
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = Buffer.from("RIFF....WEBP", "ascii");

let ownerId = "";
let clientId = "";
let eventId = "";

function db() {
  return getFirestore(createAdminApp());
}

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email Address").fill(ownerEmail);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page).toHaveURL(/\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
}

async function assets() {
  return (await db().collection("events").doc(eventId).collection("assets").get()).docs.map((doc) => ({
    id: doc.id,
    filename: String(doc.data()?.originalFilename ?? ""),
    status: String(doc.data()?.status ?? ""),
    key: String(doc.data()?.key ?? ""),
  }));
}

async function storageExists(key: string) {
  return (await fetch(`http://127.0.0.1:3100/api/test-r2-upload/${key}`, { method: "HEAD" })).status === 200;
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Upload Browser Owner" });
  clientId = await createPortalUser({ email: clientEmail, role: "client", name: "Upload Browser Client" });
  const ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId }),
  });
  const body = (await created.json()) as { event?: { id?: string } };
  if (!created.ok || !body.event?.id) throw new Error(`Could not prepare the upload gallery. Status ${created.status}.`);
  eventId = body.event.id;
});

test.afterAll(async () => {
  if (eventId) {
    const event = db().collection("events").doc(eventId);
    const collections = await event.listCollections();
    for (const collection of collections) {
      const snap = await collection.get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
    await event.delete().catch(() => undefined);
    const uploads = await db().collection("uploadAssets").where("eventId", "==", eventId).get();
    await Promise.all(uploads.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all([ownerId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

test("owner can upload several photographs and keep them after refresh", async ({ page }) => {
  await signIn(page);
  await page.locator('input[type="file"]').setInputFiles([
    { name: "batch-a.jpg", mimeType: "image/jpeg", buffer: jpeg },
    { name: "batch-b.png", mimeType: "image/png", buffer: png },
    { name: "batch-c.webp", mimeType: "image/webp", buffer: webp },
  ]);
  await expect(page.locator("article", { hasText: "batch-a.jpg" }).getByText("done · 100%")).toBeVisible();
  await expect(page.locator("article", { hasText: "batch-b.png" }).getByText("done · 100%")).toBeVisible();
  await expect(page.locator("article", { hasText: "batch-c.webp" }).getByText("done · 100%")).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "batch-a.jpg" })).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "batch-b.png" })).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "batch-c.webp" })).toBeVisible();

  await page.reload();
  await expect(page.locator(".photo-card", { hasText: "batch-a.jpg" })).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "batch-b.png" })).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "batch-c.webp" })).toBeVisible();

  const records = await assets();
  expect(records.filter((item) => item.status === "completed").map((item) => item.filename).sort()).toEqual([
    "batch-a.jpg",
    "batch-b.png",
    "batch-c.webp",
  ]);
  expect(records.filter((item) => item.status !== "completed")).toEqual([]);
  for (const record of records) {
    expect(await storageExists(record.key)).toBe(true);
  }
});

test("a failed browser upload can be retried without leaving an unfinished record", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/test-r2-upload/**", async (route) => {
    if (route.request().method() === "PUT") await route.abort("failed");
    else await route.continue();
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "retry-me.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.locator("article", { hasText: "retry-me.jpg" }).getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "retry-me.jpg" })).toHaveCount(0);

  const failed = (await assets()).filter((item) => item.filename === "retry-me.jpg");
  expect(failed).toHaveLength(1);
  expect(failed[0]?.status).toBe("aborted");
  expect(await storageExists(failed[0]?.key ?? "")).toBe(false);

  await page.unroute("**/api/test-r2-upload/**");
  await page.locator("article", { hasText: "retry-me.jpg" }).getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("article", { hasText: "retry-me.jpg" }).getByText("done · 100%")).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "retry-me.jpg" })).toBeVisible();

  const afterRetry = (await assets()).filter((item) => item.filename === "retry-me.jpg");
  expect(afterRetry.filter((item) => item.status === "completed")).toHaveLength(1);
  expect(afterRetry.filter((item) => item.status === "uploading")).toHaveLength(0);
});

test("a network failure is identified and does not hide completed photographs", async ({ page }) => {
  await signIn(page);
  await expect(page.locator(".photo-card", { hasText: "batch-a.jpg" })).toBeVisible();
  await page.route("**/api/uploads", async (route) => {
    if (route.request().method() === "POST") await route.abort("failed");
    else await route.continue();
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "network-fail.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.locator("article", { hasText: "network-fail.jpg" }).getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.locator("article", { hasText: "network-fail.jpg" }).locator(".panel-error")).toBeVisible();
  await page.unroute("**/api/uploads");
  await page.reload();
  await expect(page.locator(".photo-card", { hasText: "batch-a.jpg" })).toBeVisible();
  expect((await assets()).some((item) => item.filename === "network-fail.jpg")).toBe(false);
});

test("cancelling before the asset is created leaves no unfinished record", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/uploads", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    await route.continue();
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "cancel-before.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("article", { hasText: "cancel-before.jpg" }).getByText("cancelled")).toBeVisible();
  await page.waitForTimeout(2500);
  await page.unroute("**/api/uploads");

  const cancelled = (await assets()).filter((item) => item.filename === "cancel-before.jpg");
  expect(cancelled.every((item) => item.status !== "uploading" && item.status !== "completed")).toBe(true);
  for (const record of cancelled) {
    expect(await storageExists(record.key)).toBe(false);
  }
  await expect(page.locator(".photo-card", { hasText: "cancel-before.jpg" })).toHaveCount(0);
});

test("cancelling after the asset is created removes the unfinished upload", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/test-r2-upload/**", async (route) => {
    if (route.request().method() === "PUT") {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    await route.continue();
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "cancel-after.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.locator("article", { hasText: "cancel-after.jpg" }).getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.locator("article", { hasText: "cancel-after.jpg" }).getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("article", { hasText: "cancel-after.jpg" }).getByText("cancelled")).toBeVisible();
  await page.waitForTimeout(2500);
  await page.unroute("**/api/test-r2-upload/**");

  const cancelled = (await assets()).filter((item) => item.filename === "cancel-after.jpg");
  expect(cancelled).toHaveLength(1);
  expect(cancelled[0]?.status).toBe("aborted");
  expect(await storageExists(cancelled[0]?.key ?? "")).toBe(false);
  await expect(page.locator(".photo-card", { hasText: "cancel-after.jpg" })).toHaveCount(0);
});
