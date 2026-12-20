import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `show-more-owner-${stamp}@dusk-dawn-test.example`;
const clientEmail = `show-more-client-${stamp}@dusk-dawn-test.example`;
const clientName = "Show More Gallery Client";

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

function watchMedia(page: Page) {
  const preview: string[] = [];
  const batch: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/api/media/previews")) batch.push(url);
    if (url.includes("/api/media/") && url.includes("preview=1")) preview.push(url);
  });
  return { preview, batch };
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Show More Owner" });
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
    throw new Error(`Could not prepare the show more gallery. Status ${created.status}.`);
  }
  clientId = body.client.id;
  eventId = body.event.id;
  clientPassword = body.temporaryPassword;
  for (let index = 0; index < 30; index += 1) {
    const upload = await api("/api/uploads", ownerToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId,
        idempotencyKey: crypto.randomUUID(),
        filename: `show-${String(index).padStart(2, "0")}.jpg`,
        contentType: "image/jpeg",
        contentLength: 1200,
        subGalleryId: "main",
      }),
    });
    const uploadBody = (await upload.json()) as { assetId?: string };
    if (!upload.ok || !uploadBody.assetId) throw new Error(`Could not prepare show more photo ${index}.`);
    const complete = await api(`/api/uploads/${uploadBody.assetId}/complete`, ownerToken, { method: "POST" });
    if (!complete.ok) throw new Error(`Could not finish show more photo ${index}.`);
  }
});

test.afterAll(async () => {
  if (eventId) await deleteEventTree(eventId);
  await Promise.all([ownerId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function assertShowMore(page: Page, path: string) {
  const requests = watchMedia(page);
  await page.goto(path);
  await expect(page.locator(".photo-card img")).toHaveCount(24);
  await expect.poll(() => requests.batch.length).toBe(1);
  expect(requests.preview).toEqual([]);
  await page.getByRole("button", { name: "Show more photographs" }).click();
  await expect(page.locator(".photo-card img")).toHaveCount(30);
  await expect.poll(() => requests.batch.length).toBe(2);
  expect(requests.preview).toEqual([]);
  await page.locator(".photo-card img").first().click();
  await expect(page.locator(".lightbox img")).toBeVisible();
  await expect.poll(() => requests.preview.length).toBeGreaterThan(0);
}

test("client gallery batches thumbnails and does not reload them on Show More", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await assertShowMore(page, `/client/events/${eventId}`);
});

test("studio gallery batches thumbnails and does not reload them on Show More", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await assertShowMore(page, `/admin/manage-clients/${clientId}/events/${eventId}`);
});
