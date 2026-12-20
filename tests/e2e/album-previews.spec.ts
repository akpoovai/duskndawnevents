import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `album-preview-browser-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `album-preview-browser-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `album-preview-browser-client-${stamp}@dusk-dawn-test.example`;

let ownerId = "";
let staffId = "";
let clientId = "";
let eventId = "";
let albumId = "";
let clientPassword = "";

function db() {
  return getFirestore(createAdminApp());
}

async function signIn(page: Page, path: string, email: string, secret: string, submit: string, destination: RegExp) {
  await page.goto(path);
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: submit }).click();
  await expect(page).toHaveURL(destination);
}

function watchAlbumImages(page: Page) {
  const originals: string[] = [];
  const previews: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("127.0.0.1:0/album-projects/")) originals.push(url);
    if (url.includes("/pages/") && url.includes("/preview")) previews.push(url);
  });
  return { originals, previews };
}

async function addPage(token: string, filename: string) {
  const presign = await api(`/api/admin/albums/${albumId}/pages`, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "presign", filename, contentType: "image/jpeg", size: 1200 }),
  });
  const body = (await presign.json()) as { pageId?: string; key?: string; revision?: number };
  if (!presign.ok || !body.pageId || !body.key) throw new Error(`Could not prepare ${filename}.`);
  const complete = await api(`/api/admin/albums/${albumId}/pages`, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      action: "complete",
      pageId: body.pageId,
      key: body.key,
      filename,
      contentType: "image/jpeg",
      revision: body.revision ?? 1,
    }),
  });
  if (!complete.ok) throw new Error(`Could not finish ${filename}.`);
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Album Preview Browser Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Album Preview Browser Staff" });
  const ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Album Preview Browser Client", email: clientEmail, phone: "9344131116" }),
  });
  const body = (await created.json()) as { client?: { id?: string }; event?: { id?: string }; temporaryPassword?: string };
  if (created.status !== 200 || !body.client?.id || !body.event?.id || !body.temporaryPassword) {
    throw new Error(`Could not prepare the album preview client. Status ${created.status}.`);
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
  const album = await api("/api/admin/albums", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId, eventId, title: "Album Preview Browser" }),
  });
  const albumBody = (await album.json()) as { id?: string };
  if (!album.ok || !albumBody.id) throw new Error(`Could not create the album. Status ${album.status}.`);
  albumId = albumBody.id;
  for (let index = 1; index <= 8; index += 1) await addPage(ownerToken, `page-${index}.jpg`);
  const review = await api(`/api/admin/albums/${albumId}/actions`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "send_for_review" }),
  });
  if (!review.ok) throw new Error(`Could not send the album for review. Status ${review.status}.`);
});

test.afterAll(async () => {
  if (albumId) {
    const album = db().collection("albumProjects").doc(albumId);
    const pages = await album.collection("pages").get();
    await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
    await album.delete().catch(() => undefined);
  }
  if (eventId) {
    const ref = db().collection("events").doc(eventId);
    const collections = await ref.listCollections();
    for (const collection of collections) {
      const snap = await collection.get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
    await ref.delete().catch(() => undefined);
  }
  await Promise.all([ownerId, staffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function assertPreviewViewer(page: Page) {
  const main = page.locator(".album-page-frame img");
  await expect(main).toBeVisible();
  await expect.poll(async () => main.evaluate((node: HTMLImageElement) => node.currentSrc || node.src)).toMatch(/^blob:/);
  await expect(page.locator(".album-thumb img")).toHaveCount(8);
  const thumb = page.locator(".album-thumb img").first();
  await expect.poll(async () => thumb.evaluate((node: HTMLImageElement) => node.currentSrc || node.src)).toMatch(/^blob:/);
}

test("client album viewer uses previews and keeps review working", async ({ page }) => {
  const requests = watchAlbumImages(page);
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/albums/${albumId}`);
  await assertPreviewViewer(page);
  expect(requests.originals).toEqual([]);
  expect(requests.previews.length).toBeGreaterThan(0);
  expect(requests.previews.every((url) => url.includes("/api/client/albums/"))).toBe(true);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Page 2 of 8")).toBeVisible();
  await page.locator(".album-thumb").nth(3).click();
  await expect(page.getByText("Page 4 of 8")).toBeVisible();
  await page.getByRole("button", { name: "Approve page" }).click();
  await expect(page.getByText("1 approved")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByPlaceholder("Describe changes if requesting revisions (required)").fill("Please lighten this spread.");
  await page.getByRole("button", { name: "Request changes" }).click();
  await expect(page.getByText("1 changes")).toBeVisible();
  await page.reload();
  await assertPreviewViewer(page);
  expect(requests.originals).toEqual([]);
});

test("owner album viewer uses previews rather than originals", async ({ page }) => {
  const requests = watchAlbumImages(page);
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/albums/${albumId}`);
  await assertPreviewViewer(page);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Page 2 of 8")).toBeVisible();
  expect(requests.originals).toEqual([]);
  expect(requests.previews.every((url) => url.includes("/api/admin/albums/"))).toBe(true);
});

test("staff album viewer uses previews rather than originals", async ({ page }) => {
  const requests = watchAlbumImages(page);
  await signIn(page, "/admin/login", staffEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/albums/${albumId}`);
  await assertPreviewViewer(page);
  expect(requests.originals).toEqual([]);
  expect(requests.previews.every((url) => url.includes("/api/admin/albums/"))).toBe(true);
});
