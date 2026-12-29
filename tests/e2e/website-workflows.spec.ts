import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `website-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `website-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `website-client-${stamp}@dusk-dawn-test.example`;
const createdClientEmail = `website-created-${stamp}@dusk-dawn-test.example`;
const clientName = "Website Workflow Client";
const createdClientName = "Website Created Client";

const created: string[] = [];
let ownerId = "";
let staffId = "";
let clientId = "";
let eventId = "";
let albumId = "";
let clientPassword = "";
let createdClientId = "";
let createdEventId = "";
let extraEventId = "";
let createdAlbumId = "";
let finalPhotoId = "";
let extraPhotoId = "";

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

async function deleteAlbum(targetAlbumId: string) {
  const album = db().collection("albumProjects").doc(targetAlbumId);
  const pages = await album.collection("pages").get();
  await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
  await album.delete().catch(() => undefined);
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

async function addAlbumPage(token: string, targetAlbumId: string, filename: string) {
  const presign = await api(`/api/admin/albums/${targetAlbumId}/pages`, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "presign", filename, contentType: "image/jpeg", size: 1200 }),
  });
  const body = (await presign.json()) as { pageId?: string; key?: string; revision?: number };
  if (!presign.ok || !body.pageId || !body.key) throw new Error(`Could not prepare ${filename}.`);
  const complete = await api(`/api/admin/albums/${targetAlbumId}/pages`, token, {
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

async function assertFitsPhone(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(8);
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Website Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Website Staff" });
  created.push(ownerId, staffId);
  const ownerToken = await emulatorToken(ownerId);
  const createdClient = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: clientName, email: clientEmail, phone: "9344131116" }),
  });
  const createdBody = (await createdClient.json()) as {
    client?: { id?: string };
    event?: { id?: string };
    temporaryPassword?: string;
  };
  if (!createdClient.ok || !createdBody.client?.id || !createdBody.event?.id || !createdBody.temporaryPassword) {
    throw new Error(`Could not prepare the website client. Status ${createdClient.status}.`);
  }
  clientId = createdBody.client.id;
  eventId = createdBody.event.id;
  clientPassword = createdBody.temporaryPassword;
  created.push(clientId);
  finalPhotoId = await uploadPhoto(ownerToken, "final.jpg");
  extraPhotoId = await uploadPhoto(ownerToken, "extra.jpg");
  const member = await api(`/api/admin/events/${eventId}/members/${staffId}`, ownerToken, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "editor" }),
  });
  if (!member.ok) throw new Error(`Could not assign the staff member. Status ${member.status}.`);
  const album = await api("/api/admin/albums", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId, eventId, title: "Website Workflow Album" }),
  });
  const albumBody = (await album.json()) as { id?: string };
  if (!album.ok || !albumBody.id) throw new Error(`Could not create the album. Status ${album.status}.`);
  albumId = albumBody.id;
  await addAlbumPage(ownerToken, albumId, "page.jpg");
  const review = await api(`/api/admin/albums/${albumId}/actions`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "send_for_review" }),
  });
  if (!review.ok) throw new Error(`Could not send the album for review. Status ${review.status}.`);
});

test.afterAll(async () => {
  for (const target of [eventId, createdEventId, extraEventId].filter(Boolean)) {
    await deleteEventTree(target);
  }
  for (const target of [albumId, createdAlbumId].filter(Boolean)) {
    await deleteAlbum(target);
  }
  if (createdClientId) created.push(createdClientId);
  await Promise.all(created.map((uid) => deletePortalUser(uid)));
});

test("owner creates a client, gallery folder, event, and album in the studio", async ({ page }) => {
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  const createForm = page.locator("form.workflow-form");
  await createForm.locator('input[name="name"]').fill(createdClientName);
  await createForm.locator('input[name="email"]').fill(createdClientEmail);
  await page.getByRole("button", { name: "Create Client & Gallery" }).click();
  await expect(page.getByText("Client and gallery created.")).toBeVisible();
  await expect(page.getByText(createdClientEmail)).toBeVisible();
  await expect(page).toHaveURL(/clientId=/);
  const createdUrl = new URL(page.url());
  createdClientId = createdUrl.searchParams.get("clientId") ?? "";
  createdEventId = createdUrl.searchParams.get("eventId") ?? "";
  expect(createdClientId).not.toBe("");
  expect(createdEventId).not.toBe("");
  created.push(createdClientId);

  await page.getByPlaceholder("Haldi, Wedding…").fill("Ceremony");
  await page.locator('input[type="date"]').fill("2026-12-20");
  await page.getByRole("button", { name: "Add folder" }).click();
  await expect(page.getByText("Folder added.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ceremony" })).toBeVisible();

  await page.goto("/admin/events");
  await page.locator('select[name="clientId"]').selectOption(createdClientId);
  await page.locator('input[name="name"]').fill(`Reception ${stamp}`);
  await page.locator('input[name="date"]').fill("2026-12-21");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/admin\/events\/.+/);
  extraEventId = page.url().split("/").pop() ?? "";
  expect(extraEventId).not.toBe("");
  await expect(page.getByRole("heading", { name: `Reception ${stamp}` })).toBeVisible();

  await page.goto("/admin/albums");
  await page.getByRole("link", { name: "Create Album" }).click();
  await page.getByLabel("Client").selectOption(createdClientId);
  await page.getByLabel("Event").selectOption(createdEventId);
  await page.getByLabel("Album title").fill("Website Created Album");
  await page.getByRole("button", { name: "Create album" }).click();
  await expect(page).toHaveURL(/\/admin\/albums\/.+/);
  createdAlbumId = page.url().split("/").pop() ?? "";
  expect(createdAlbumId).not.toBe("");
  await expect(page.getByRole("heading", { name: "Website Created Album" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send for client review" })).toBeVisible();
});

test("staff opens assigned work, manages a photograph, and uploads a photograph", async ({ page }) => {
  await signIn(page, "/admin/login", staffEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await expect(page.getByText("final.jpg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  const finalCard = page.locator(".photo-card", { hasText: "final.jpg" });
  await finalCard.getByRole("button", { name: "Include in final photographs" }).click();
  await expect(finalCard.getByRole("button", { name: "Remove from final photographs" })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "staff-upload.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  });
  await expect(page.locator("article", { hasText: "staff-upload.jpg" }).getByText("done · 100%")).toBeVisible();
  await expect(page.locator(".photo-card", { hasText: "staff-upload.jpg" })).toBeVisible();
});

test("client views the gallery, keeps a selection after refresh, and cannot download before approval", async ({ page }) => {
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await expect(page.getByRole("heading", { level: 1, name: clientName })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open final.jpg" })).toBeVisible();
  await page.getByRole("button", { name: "SELECT" }).first().click();
  await expect(page.getByRole("button", { name: "Unselect for album" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Unselect for album" })).toBeVisible();
  await expect(page.getByRole("button", { name: "DOWNLOAD" })).toHaveCount(0);
  await page.getByRole("button", { name: "Request download permission" }).click();
  await expect(page.getByText("Your download request is pending. The studio will notify you when it is reviewed.")).toBeVisible();
});

test("owner approves downloads and the client downloads only the authorised photograph", async ({ page }) => {
  const clientToken = await emulatorToken(clientId);
  const pending = await api(`/api/client/events/${eventId}/download-request`, clientToken, { method: "POST" });
  expect([200, 409]).toContain(pending.status);

  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await expect(page.getByText("Download permission requested")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Approve downloads" }).click();
  await expect(page.getByText("Downloads: Approved")).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await expect(page.getByText("Your download permission is approved. Use the Downloads menu when you are ready.")).toBeVisible();
  await expect(page.getByRole("button", { name: "DOWNLOAD" })).toHaveCount(1);

  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText("Download permission approved")).toBeVisible();

  await page.route("http://127.0.0.1:0/**", (route) => route.abort());
  const downloadResponse = page.waitForResponse(
    (response) => response.url().includes(`/api/media/${finalPhotoId}`) && response.url().includes("download=1"),
  );
  await page.getByRole("button", { name: "DOWNLOAD" }).click();
  expect((await downloadResponse).status()).toBe(200);

  const extra = await api(`/api/media/${extraPhotoId}?download=1`, clientToken);
  expect(extra.status).toBe(403);
});

test("client approves the album and records final approval", async ({ page }) => {
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/albums/${albumId}`);
  await expect(page.getByRole("heading", { name: "Website Workflow Album" })).toBeVisible();
  await page.getByRole("button", { name: "Approve page" }).click();
  await expect(page.getByText("1 approved")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Final album approval" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
});

test("owner, staff, and client portals stay usable on a phone", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    baseURL: "http://127.0.0.1:3100",
  });
  const page = await context.newPage();
  try {
    await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
    await expect(page.getByRole("heading", { name: "Create Client Gallery" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
    await assertFitsPhone(page);
    await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
    await expect(page.getByText("final.jpg")).toBeVisible();
    await assertFitsPhone(page);
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    await signIn(page, "/admin/login", staffEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
    await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
    await expect(page.getByText("final.jpg")).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await assertFitsPhone(page);
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
    await expect(page.getByRole("link", { name: "Galleries" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Albums" })).toBeVisible();
    await assertFitsPhone(page);
    await page.goto(`/client/events/${eventId}`);
    await expect(page.getByRole("heading", { level: 1, name: clientName })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open final.jpg" })).toBeVisible();
    await assertFitsPhone(page);
    await page.goto(`/client/albums/${albumId}`);
    await expect(page.getByRole("heading", { name: "Website Workflow Album" })).toBeVisible();
    await assertFitsPhone(page);
  } finally {
    await context.close();
  }
});
