import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `portal-ui-browser-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `portal-ui-browser-staff-${stamp}@dusk-dawn-test.example`;
const emptyEmail = `portal-ui-browser-empty-${stamp}@dusk-dawn-test.example`;
const clientEmail = `portal-ui-browser-client-${stamp}@dusk-dawn-test.example`;

const created: string[] = [];
let ownerId = "";
let staffId = "";
let emptyClientId = "";
let clientId = "";
let eventId = "";
let albumId = "";
let clientPassword = "";
let failAssetId = "";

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

async function uploadPhoto(token: string, filename: string) {
  const upload = await api("/api/uploads", token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: `${filename.replaceAll(".", "-")}-${stamp}`,
      filename,
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: "main",
    }),
  });
  const body = (await upload.json()) as { assetId?: string };
  if (!upload.ok || !body.assetId) throw new Error(`Could not prepare ${filename}. Status ${upload.status}.`);
  const complete = await api(`/api/uploads/${body.assetId}/complete`, token, { method: "POST" });
  if (!complete.ok) throw new Error(`Could not finish ${filename}. Status ${complete.status}.`);
  return body.assetId;
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Portal UI Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Portal UI Staff" });
  emptyClientId = await createPortalUser({ email: emptyEmail, role: "client", name: "Portal UI Empty" });
  created.push(ownerId, staffId, emptyClientId);
  const ownerToken = await emulatorToken(ownerId);
  const createdClient = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Portal UI Client", email: clientEmail, phone: "9344131116" }),
  });
  const createdBody = (await createdClient.json()) as {
    client?: { id?: string };
    event?: { id?: string };
    temporaryPassword?: string;
  };
  if (!createdClient.ok || !createdBody.client?.id || !createdBody.event?.id || !createdBody.temporaryPassword) {
    throw new Error(`Could not prepare the portal UI client. Status ${createdClient.status}.`);
  }
  clientId = createdBody.client.id;
  eventId = createdBody.event.id;
  clientPassword = createdBody.temporaryPassword;
  created.push(clientId);
  failAssetId = `fail-portal-${stamp}`;
  await db().collection("events").doc(eventId).collection("assets").doc(failAssetId).set({
    subGalleryId: "main",
    originalFilename: "fail-portal-ui.jpg",
    contentType: "image/jpeg",
    size: 12,
    status: "completed",
    key: `dusk-r2-mock/fail/${stamp}.jpg`,
    createdAt: Date.now(),
  });
  await db().collection("uploadAssets").doc(failAssetId).set({ eventId, uid: ownerId, createdAt: Date.now() });
  await uploadPhoto(ownerToken, "ok-portal-ui.jpg");
  const member = await api(`/api/admin/events/${eventId}/members/${staffId}`, ownerToken, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "editor" }),
  });
  if (!member.ok) throw new Error(`Could not assign the staff member. Status ${member.status}.`);

  const album = await api("/api/admin/albums", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId, eventId, title: "Portal UI Album" }),
  });
  const albumBody = (await album.json()) as { id?: string };
  if (!album.ok || !albumBody.id) throw new Error(`Could not create the album. Status ${album.status}.`);
  albumId = albumBody.id;
  const presign = await api(`/api/admin/albums/${albumId}/pages`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "presign", filename: "page.jpg", contentType: "image/jpeg", size: 4 }),
  });
  const presignBody = (await presign.json()) as { pageId?: string; key?: string; revision?: number };
  if (!presign.ok || !presignBody.pageId || !presignBody.key) {
    throw new Error(`Could not prepare the album page. Status ${presign.status}.`);
  }
  const complete = await api(`/api/admin/albums/${albumId}/pages`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      action: "complete",
      pageId: presignBody.pageId,
      key: presignBody.key,
      filename: "page.jpg",
      contentType: "image/jpeg",
      revision: presignBody.revision ?? 1,
    }),
  });
  if (!complete.ok) throw new Error(`Could not finish the album page. Status ${complete.status}.`);
  const review = await api(`/api/admin/albums/${albumId}/actions`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "send_for_review" }),
  });
  if (!review.ok) throw new Error(`Could not send the album for review. Status ${review.status}.`);
});

test.afterAll(async () => {
  if (eventId) await deleteEventTree(eventId);
  if (albumId) {
    const album = db().collection("albumProjects").doc(albumId);
    const pages = await album.collection("pages").get();
    await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
    await album.delete().catch(() => undefined);
  }
  await Promise.all(created.map((uid) => deletePortalUser(uid)));
});

test("missing admin records show their error instead of a permanent loading message", async ({ page }) => {
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto("/admin/enquiries/does-not-exist");
  await expect(page.getByText("Enquiry not found.")).toBeVisible();
  await expect(page.getByText("Loading enquiry…")).toHaveCount(0);

  await page.goto("/admin/albums/does-not-exist");
  await expect(page.getByText("Album was not found.")).toBeVisible();
  await expect(page.getByText("Loading album…")).toHaveCount(0);

  await page.goto("/admin/manage-clients/does-not-exist/events/does-not-exist");
  await expect(page.getByText("Event was not found.")).toBeVisible();
  await expect(page.getByText("Loading gallery…")).toHaveCount(0);
});

test("a failed photo stays visible and a storage failure does not discard the record", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  const failed = page.locator(".photo-card", { hasText: "fail-portal-ui.jpg" });
  await expect(failed.getByText("The photo file could not be opened.")).toBeVisible();
  await expect(page.locator('img[alt="ok-portal-ui.jpg"]')).toHaveCount(1);

  await failed.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete this file?" }).getByRole("button", { name: "Delete file" }).click();
  await expect(page.getByText("The photo file could not be removed. The gallery record was kept.")).toBeVisible();
  await expect(failed).toBeVisible();
  expect(pageErrors).toEqual([]);

  await db().collection("events").doc(eventId).collection("favourites").doc(failAssetId).set({ createdAt: Date.now() });
  await page.reload();
  page.once("dialog", (dialog) => dialog.dismiss());
  await failed.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete file" }).click();
  await expect(page.getByText("Confirm forced delete.")).toHaveCount(0);
  await expect(failed).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("staff can open the gallery and records without owner-only controls", async ({ page }) => {
  await signIn(page, "/admin/login", staffEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto("/admin/client-records");
  await expect(page.locator(".archive-count")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear every record" })).toHaveCount(0);

  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await expect(page.getByText("fail-portal-ui.jpg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
});

test("the client album list shows a loading state before the empty state", async ({ page }) => {
  await page.route("**/api/client/albums", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await signIn(page, "/client/login", emptyEmail, password, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto("/client/albums");
  await expect(page.getByText("Loading albums…")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No albums yet." })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No albums yet." })).toBeVisible();
});

test("a client sees a missing album error and a revision validation message", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto("/client/albums/does-not-exist");
  await expect(page.locator(".client-albums-alert")).toHaveText("Album was not found.");
  await expect(page.getByText("Opening album…")).toHaveCount(0);

  await page.goto(`/client/albums/${albumId}`);
  await expect(page.getByRole("heading", { name: "Portal UI Album" })).toBeVisible();
  await page.getByRole("button", { name: "Request changes" }).click();
  await expect(page.locator(".client-albums-alert")).toHaveText("Please describe the changes you need.");
  expect(pageErrors).toEqual([]);
});
