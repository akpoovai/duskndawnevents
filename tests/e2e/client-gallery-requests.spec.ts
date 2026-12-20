import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const ownerEmail = `gallery-req-owner-${stamp}@dusk-dawn-test.example`;
const clientEmail = `gallery-req-client-${stamp}@dusk-dawn-test.example`;
const otherEmail = `gallery-req-other-${stamp}@dusk-dawn-test.example`;
const clientName = "Gallery Request Client";

let ownerId = "";
let clientId = "";
let otherClientId = "";
let eventId = "";
let receptionId = "";
let ceremonyId = "";
let clientPassword = "";
let otherPassword = "";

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

async function uploadPhoto(ownerToken: string, folderId: string, filename: string) {
  const upload = await api("/api/uploads", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: crypto.randomUUID(),
      filename,
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: folderId,
    }),
  });
  const uploadBody = (await upload.json()) as { assetId?: string };
  if (!upload.ok || !uploadBody.assetId) throw new Error(`Could not prepare ${filename}. Status ${upload.status}.`);
  const complete = await api(`/api/uploads/${uploadBody.assetId}/complete`, ownerToken, { method: "POST" });
  if (!complete.ok) throw new Error(`Could not finish ${filename}. Status ${complete.status}.`);
}

function watchGalleryRequests(page: Page) {
  const gallery: string[] = [];
  const album: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") return;
    const url = new URL(request.url());
    if (url.pathname === `/api/client/events/${eventId}`) gallery.push(`${url.pathname}${url.search}`);
    if (url.pathname === `/api/client/events/${eventId}/album`) album.push(url.pathname);
  });
  return { gallery, album };
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Gallery Request Owner" });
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
    throw new Error(`Could not prepare the gallery request client. Status ${created.status}.`);
  }
  clientId = body.client.id;
  eventId = body.event.id;
  clientPassword = body.temporaryPassword;

  const other = await api("/api/admin/clients", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Gallery Request Other", email: otherEmail, phone: "9000000000" }),
  });
  const otherBody = (await other.json()) as { client?: { id?: string }; temporaryPassword?: string };
  if (!other.ok || !otherBody.client?.id || !otherBody.temporaryPassword) {
    throw new Error(`Could not prepare the other gallery request client. Status ${other.status}.`);
  }
  otherClientId = otherBody.client.id;
  otherPassword = otherBody.temporaryPassword;

  const reception = await api(`/api/admin/events/${eventId}/sub-galleries`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Reception" }),
  });
  const receptionBody = (await reception.json()) as { id?: string };
  if (!reception.ok || !receptionBody.id) throw new Error(`Could not prepare the reception folder. Status ${reception.status}.`);
  receptionId = receptionBody.id;

  const ceremony = await api(`/api/admin/events/${eventId}/sub-galleries`, ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Ceremony" }),
  });
  const ceremonyBody = (await ceremony.json()) as { id?: string };
  if (!ceremony.ok || !ceremonyBody.id) throw new Error(`Could not prepare the ceremony folder. Status ${ceremony.status}.`);
  ceremonyId = ceremonyBody.id;

  await uploadPhoto(ownerToken, receptionId, "reception.jpg");
  await uploadPhoto(ownerToken, ceremonyId, "ceremony.jpg");
});

test.afterAll(async () => {
  if (eventId) await deleteEventTree(eventId);
  await Promise.all([ownerId, clientId, otherClientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

test("opening a client gallery makes one gallery GET and still loads the album", async ({ page }) => {
  const requests = watchGalleryRequests(page);
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await expect(page.getByRole("heading", { level: 1, name: clientName })).toBeVisible();
  await expect(page.locator(".photo-card img").first()).toBeVisible();
  await expect.poll(() => requests.album.length).toBe(1);
  expect(requests.gallery).toEqual([`/api/client/events/${eventId}`]);
  await expect(page.getByRole("button", { name: "Reception", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ceremony", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open reception.jpg" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open ceremony.jpg" })).toHaveCount(0);
});

test("favourite refresh and folder changes retrieve updated gallery data", async ({ page }) => {
  const requests = watchGalleryRequests(page);
  await signIn(page, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await expect(page.getByRole("button", { name: "Open reception.jpg" })).toBeVisible();
  expect(requests.gallery).toEqual([`/api/client/events/${eventId}`]);

  await page.getByRole("button", { name: "Favourite" }).click();
  await expect(page.getByRole("button", { name: "Remove favourite" })).toBeVisible();
  await expect.poll(() => requests.gallery.length).toBe(2);
  expect(requests.gallery[1]).toBe(`/api/client/events/${eventId}?subGalleryId=${receptionId}`);

  await page.getByRole("button", { name: "Ceremony", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open ceremony.jpg" })).toBeVisible();
  await expect.poll(() => requests.gallery.length).toBe(3);
  expect(requests.gallery[2]).toBe(`/api/client/events/${eventId}?subGalleryId=${ceremonyId}`);
});

test("another client cannot open the gallery", async ({ page }) => {
  await signIn(page, "/client/login", otherEmail, otherPassword, "VIEW YOUR GALLERY", /\/client$/);
  await page.goto(`/client/events/${eventId}`);
  await expect(page.getByText("Event was not found.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: clientName })).toHaveCount(0);
});
