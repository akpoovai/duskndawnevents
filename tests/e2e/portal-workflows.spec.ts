import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `workflow-browser-owner-${stamp}@dusk-dawn-test.example`;
const emptyEmail = `workflow-browser-empty-${stamp}@dusk-dawn-test.example`;
const clientEmail = `workflow-browser-client-${stamp}@dusk-dawn-test.example`;
const otherEmail = `workflow-browser-other-${stamp}@dusk-dawn-test.example`;
const inactiveEmail = `workflow-browser-inactive-${stamp}@dusk-dawn-test.example`;
const clientName = "Browser Gallery Client";

const created: string[] = [];
let ownerId = "";
let clientId = "";
let otherClientId = "";
let inactiveClientId = "";
let emptyClientId = "";
let eventId = "";
let otherPassword = "";
let clientPassword = "";
let inactivePassword = "";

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

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Browser Owner" });
  emptyClientId = await createPortalUser({ email: emptyEmail, role: "client", name: "Browser Empty" });
  created.push(ownerId, emptyClientId);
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
  if (createdClient.status !== 200 || !createdBody.client?.id || !createdBody.event?.id || !createdBody.temporaryPassword) {
    throw new Error(`Could not prepare the browser client. Status ${createdClient.status}.`);
  }
  clientId = createdBody.client.id;
  eventId = createdBody.event.id;
  clientPassword = createdBody.temporaryPassword;
  created.push(clientId);

  const other = await api("/api/admin/clients", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Browser Other Client", email: otherEmail, phone: "9000000000" }),
  });
  const otherBody = (await other.json()) as { client?: { id?: string }; temporaryPassword?: string };
  if (!other.ok || !otherBody.client?.id || !otherBody.temporaryPassword) {
    throw new Error(`Could not prepare the other browser client. Status ${other.status}.`);
  }
  otherClientId = otherBody.client.id;
  otherPassword = otherBody.temporaryPassword;
  created.push(otherClientId);

  const inactive = await api("/api/admin/clients", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Browser Inactive", email: inactiveEmail, phone: "9344131116" }),
  });
  const inactiveBody = (await inactive.json()) as { client?: { id?: string }; temporaryPassword?: string };
  if (!inactive.ok || !inactiveBody.client?.id || !inactiveBody.temporaryPassword) {
    throw new Error(`Could not prepare the inactive browser client. Status ${inactive.status}.`);
  }
  inactiveClientId = inactiveBody.client.id;
  inactivePassword = inactiveBody.temporaryPassword;
  created.push(inactiveClientId);
  const disabled = await api(`/api/admin/clients/${inactiveClientId}`, ownerToken, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "inactive" }),
  });
  if (!disabled.ok) throw new Error(`Could not deactivate the browser client. Status ${disabled.status}.`);

  const upload = await api("/api/uploads", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: `browser-photo-${stamp}`,
      filename: "photo.jpg",
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: "main",
    }),
  });
  const uploadBody = (await upload.json()) as { assetId?: string };
  if (!upload.ok || !uploadBody.assetId) throw new Error(`Could not prepare the browser photo. Status ${upload.status}.`);
  const complete = await api(`/api/uploads/${uploadBody.assetId}/complete`, ownerToken, { method: "POST" });
  if (!complete.ok) throw new Error(`Could not finish the browser photo. Status ${complete.status}.`);
});

test.afterAll(async () => {
  if (eventId) await deleteEventTree(eventId);
  await Promise.all(created.map((uid) => deletePortalUser(uid)));
});

test("signed-out visits to protected pages return to the matching login", async ({ page }) => {
  await page.goto("/admin/create-gallery");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/client");
  await expect(page).toHaveURL(/\/client\/login$/);
});

test("invalid and inactive credentials stay on the login page", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email Address").fill(ownerEmail);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page.getByText("The email or password is incorrect.")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await page.goto("/client/login");
  await page.getByLabel("Email Address").fill(clientEmail);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "VIEW YOUR GALLERY" }).click();
  await expect(page.getByText("The email or password is incorrect.")).toBeVisible();
  await expect(page).toHaveURL(/\/client\/login$/);

  await page.goto("/client/login");
  await page.getByLabel("Email Address").fill(inactiveEmail);
  await page.getByLabel("Password").fill(inactivePassword);
  await page.getByRole("button", { name: "VIEW YOUR GALLERY" }).click();
  await expect(page.getByText("The email or password is incorrect.")).toBeVisible();
  await expect(page).toHaveURL(/\/client\/login$/);
});

test("an admin session survives reload and logout returns to the login page", async ({ page }) => {
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await page.goto(`/admin/manage-clients/${clientId}`);
  await expect(page.getByRole("heading", { level: 1, name: clientName })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin/create-gallery");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("a client sees an empty dashboard, then their own gallery, and not another client's gallery", async ({ browser }) => {
  const emptyContext = await browser.newContext();
  const emptyPage = await emptyContext.newPage();
  await signIn(emptyPage, "/client/login", emptyEmail, password, "VIEW YOUR GALLERY", /\/client$/);
  await expect(emptyPage.getByRole("heading", { name: "No galleries yet." })).toBeVisible();
  await emptyContext.close();

  const clientContext = await browser.newContext();
  const clientPage = await clientContext.newPage();
  await signIn(clientPage, "/client/login", clientEmail, clientPassword, "VIEW YOUR GALLERY", /\/client$/);
  await expect(clientPage.getByRole("heading", { level: 3, name: clientName })).toBeVisible();
  await clientPage.goto(`/client/events/${eventId}`);
  await expect(clientPage.getByRole("heading", { level: 1, name: clientName })).toBeVisible();
  await expect(clientPage.getByText("Your Gallery Is Being Prepared")).toHaveCount(0);
  await clientPage.getByRole("button", { name: "Favourite" }).click();
  await expect(clientPage.getByRole("button", { name: "Remove favourite" })).toBeVisible();
  await clientPage.getByRole("button", { name: "Select for album" }).click();
  await expect(clientPage.getByRole("button", { name: "Unselect for album" })).toBeVisible();
  await clientPage.getByRole("button", { name: "Log out" }).click();
  await expect(clientPage).toHaveURL(/\/client\/login$/);
  await clientPage.goto(`/client/events/${eventId}`);
  await expect(clientPage).toHaveURL(/\/client\/login$/);
  await clientContext.close();

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await signIn(otherPage, "/client/login", otherEmail, otherPassword, "VIEW YOUR GALLERY", /\/client$/);
  await otherPage.goto(`/client/events/${eventId}`);
  await expect(otherPage.getByText("Event was not found.")).toBeVisible();
  await expect(otherPage.getByRole("heading", { level: 1, name: clientName })).toHaveCount(0);
  await otherContext.close();
});
