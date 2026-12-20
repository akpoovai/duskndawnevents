import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `thumb-browser-owner-${stamp}@dusk-dawn-test.example`;
const clientEmail = `thumb-browser-client-${stamp}@dusk-dawn-test.example`;
const clientName = "Thumbnail Gallery Client";

let ownerId = "";
let clientId = "";
let eventId = "";
let clientPassword = "";

function db() {
  return getFirestore(createAdminApp());
}

async function deleteEventTree(targetEventId: string) {
  const ref = db().collection("events").doc(targetEventId);
  const assets = await ref.collection("assets").get();
  await Promise.all(assets.docs.map((doc) => db().collection("uploadAssets").doc(doc.id).delete().catch(() => undefined)));
  const collections = await ref.listCollections();
  for (const collection of collections) {
    const snap = await collection.get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
  await ref.delete().catch(() => undefined);
}

async function signIn(page: Page, path: string, email: string, secret: string, submit: string, destination: RegExp) {
  await page.goto(path);
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: submit }).click();
  await expect(page).toHaveURL(destination);
}

function watchMediaRequests(page: Page) {
  const preview: string[] = [];
  const batch: string[] = [];
  const originals: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/api/media/previews")) batch.push(url);
    if (url.includes("/api/media/") && url.includes("preview=1")) preview.push(url);
    if (url.includes("/api/media/") && !url.includes("/api/media/previews") && !url.includes("preview=1") && !url.includes("download=1")) originals.push(url);
    if (url.includes("127.0.0.1:0/")) originals.push(url);
  });
  return { preview, batch, originals };
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Thumbnail Owner" });
  const ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: clientName, email: clientEmail, phone: "9344131116" }),
  });
  const body = (await created.json()) as {
    client?: { id?: string };
    event?: { id?: string };
    temporaryPassword?: string;
  };
  if (created.status !== 200 || !body.client?.id || !body.event?.id || !body.temporaryPassword) {
    throw new Error(`Could not prepare the thumbnail gallery. Status ${created.status}.`);
  }
  clientId = body.client.id;
  eventId = body.event.id;
  clientPassword = body.temporaryPassword;
  const upload = await api("/api/uploads", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: `thumb-browser-${stamp}`,
      filename: "thumb.jpg",
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: "main",
    }),
  });
  const uploadBody = (await upload.json()) as { assetId?: string };
  if (!upload.ok || !uploadBody.assetId) throw new Error(`Could not prepare the thumbnail photo. Status ${upload.status}.`);
  const complete = await api(`/api/uploads/${uploadBody.assetId}/complete`, ownerToken, { method: "POST" });
  if (!complete.ok) throw new Error(`Could not finish the thumbnail photo. Status ${complete.status}.`);
});

test.afterAll(async () => {
  if (eventId) await deleteEventTree(eventId);
  await Promise.all([ownerId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function assertGalleryThumbnails(page: Page) {
  const image = page.locator(".photo-card img").first();
  await expect(image).toBeVisible();
  await expect.poll(async () => image.evaluate((node: HTMLImageElement) => node.currentSrc || node.src)).toMatch(/^blob:/);
  const natural = await image.evaluate((node: HTMLImageElement) => ({
    width: node.naturalWidth,
    height: node.naturalHeight,
  }));
  expect(natural.width).toBeGreaterThan(0);
  expect(natural.height).toBeGreaterThan(0);
  expect(natural.width).toBeLessThanOrEqual(1280);
}

test("client gallery thumbnails use resized previews on desktop", async ({ page }) => {
  const requests = watchMediaRequests(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await assertGalleryThumbnails(page);
  expect(requests.batch.length + requests.preview.length).toBeGreaterThan(0);
  expect(requests.originals).toEqual([]);
});

test("client gallery thumbnails use resized previews on a phone", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    baseURL: "http://127.0.0.1:3100",
  });
  const page = await context.newPage();
  const requests = watchMediaRequests(page);
  try {
    await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
    await page.goto(`/client/events/${eventId}`);
    await assertGalleryThumbnails(page);
    expect(requests.batch.length + requests.preview.length).toBeGreaterThan(0);
    expect(requests.originals).toEqual([]);
  } finally {
    await context.close();
  }
});

test("studio gallery thumbnails use resized previews rather than originals", async ({ page }) => {
  const requests = watchMediaRequests(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await assertGalleryThumbnails(page);
  expect(requests.batch.length + requests.preview.length).toBeGreaterThan(0);
  expect(requests.originals).toEqual([]);
});
