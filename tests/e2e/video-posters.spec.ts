import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `poster-browser-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `poster-browser-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `poster-browser-client-${stamp}@dusk-dawn-test.example`;

let ownerId = "";
let staffId = "";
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
  const originals: string[] = [];
  const posters: string[] = [];
  const playback: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("127.0.0.1:0/") && url.includes(".mp4")) originals.push(url);
    if (url.includes("/api/media/") && url.includes("poster=1")) posters.push(url);
    if (url.includes("/api/media/") && !url.includes("poster=1") && !url.includes("preview=1") && !url.includes("download=1") && !url.includes("/api/media/previews")) {
      playback.push(url);
    }
  });
  return { originals, posters, playback };
}

async function addAsset(token: string, filename: string, contentType: string, size: number) {
  const upload = await api("/api/uploads", token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: `${filename.replaceAll(".", "-")}-${stamp}`,
      filename,
      contentType,
      contentLength: size,
      subGalleryId: "main",
    }),
  });
  const body = (await upload.json()) as { assetId?: string };
  if (!upload.ok || !body.assetId) throw new Error(`Could not prepare ${filename}. Status ${upload.status}.`);
  const complete = await api(`/api/uploads/${body.assetId}/complete`, token, { method: "POST" });
  if (!complete.ok) throw new Error(`Could not finish ${filename}. Status ${complete.status}.`);
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Poster Browser Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Poster Browser Staff" });
  const ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Poster Browser Client", email: clientEmail, phone: "9344131116" }),
  });
  const body = (await created.json()) as { client?: { id?: string }; event?: { id?: string }; temporaryPassword?: string };
  if (created.status !== 200 || !body.client?.id || !body.event?.id || !body.temporaryPassword) {
    throw new Error(`Could not prepare the poster gallery. Status ${created.status}.`);
  }
  clientId = body.client.id;
  eventId = body.event.id;
  clientPassword = body.temporaryPassword;
  const member = await api(`/api/admin/events/${eventId}/members/${staffId}`, ownerToken, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "editor" }),
  });
  if (!member.ok) throw new Error(`Could not assign staff. Status ${member.status}.`);
  await addAsset(ownerToken, "still.jpg", "image/jpeg", 1200);
  await addAsset(ownerToken, "clip.mp4", "video/mp4", 8_000_000);
});

test.afterAll(async () => {
  if (eventId) await deleteEventTree(eventId);
  await Promise.all([ownerId, staffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function assertPosterCard(page: Page) {
  const card = page.getByRole("button", { name: "Open clip.mp4" });
  await expect(card).toBeVisible();
  const image = card.locator("img");
  await expect(image).toBeVisible();
  await expect.poll(async () => image.evaluate((node: HTMLImageElement) => node.currentSrc || node.src)).toMatch(/^blob:/);
  await expect(card.locator("video")).toHaveCount(0);
}

test("client gallery uses a video poster and loads the original only for playback", async ({ page }) => {
  const requests = watchMedia(page);
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await assertPosterCard(page);
  expect(requests.posters.length).toBeGreaterThan(0);
  expect(requests.originals).toEqual([]);
  expect(requests.playback).toEqual([]);
  await page.getByRole("button", { name: "Open clip.mp4" }).click();
  await expect(page.locator(".lightbox video")).toBeVisible();
  expect(requests.playback.length).toBeGreaterThan(0);
});

test("owner gallery uses a video poster rather than the original file", async ({ page }) => {
  const requests = watchMedia(page);
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await assertPosterCard(page);
  expect(requests.posters.length).toBeGreaterThan(0);
  expect(requests.originals).toEqual([]);
  expect(requests.playback).toEqual([]);
});

test("staff gallery uses a video poster rather than the original file", async ({ page }) => {
  const requests = watchMedia(page);
  await signIn(page, "/admin/login", staffEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await assertPosterCard(page);
  expect(requests.posters.length).toBeGreaterThan(0);
  expect(requests.originals).toEqual([]);
});
