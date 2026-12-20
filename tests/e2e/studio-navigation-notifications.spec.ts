import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `e5-nav-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `e5-nav-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `e5-nav-client-${stamp}@dusk-dawn-test.example`;

let ownerId = "";
let staffId = "";
let clientId = "";
const adminIds: string[] = [];
const clientNoteIds: string[] = [];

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

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "E5 Nav Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "E5 Nav Staff" });
  clientId = await createPortalUser({ email: clientEmail, role: "client", name: "E5 Nav Client" });
  const now = Date.now();
  for (let index = 0; index < 3; index += 1) {
    const admin = await db().collection("adminNotifications").add({
      type: "reminder",
      reminderId: `e5-nav-${stamp}-${index}`,
      title: `E5 Nav Admin ${index}`,
      message: "Fixture",
      date: "",
      notifyAt: now - index,
      read: false,
      readAt: null,
      createdAt: now - index,
      href: "",
    });
    adminIds.push(admin.id);
    const client = await db().collection("clientPortalNotifications").add({
      clientId,
      albumId: `album-${stamp}`,
      type: "album_ready",
      title: `E5 Nav Client ${index}`,
      message: "Fixture",
      href: "/client",
      read: false,
      readAt: null,
      createdAt: now - index,
    });
    clientNoteIds.push(client.id);
  }
});

test.afterAll(async () => {
  await Promise.all(adminIds.map((id) => db().collection("adminNotifications").doc(id).delete().catch(() => undefined)));
  await Promise.all(clientNoteIds.map((id) => db().collection("clientPortalNotifications").doc(id).delete().catch(() => undefined)));
  await Promise.all([ownerId, staffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function measureStudioNavigation(page: Page, email: string) {
  const manage: string[] = [];
  const notes: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/admin/manage-clients") manage.push(url.pathname);
    if (url.pathname === "/api/admin/notifications" && request.method() === "GET") notes.push(url.pathname);
  });
  await signIn(page, "/admin/login", email, password, "SIGN IN", /\/admin\/create-gallery$/);
  await expect.poll(() => notes.length).toBeGreaterThan(0);
  const notesAfterLogin = notes.length;
  await page.getByRole("button", { name: /Notifications/ }).click();
  await expect(page.getByRole("dialog", { name: "Notification center" })).toBeVisible();
  expect(notes.length).toBe(notesAfterLogin);
  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/clients$/);
  await page.getByRole("link", { name: "Albums", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/albums$/);
  await page.getByRole("link", { name: "Enquiries", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/enquiries$/);
  expect(manage.length).toBe(1);
}

test("owner studio navigation reuses manage-clients data and opening the bell does not refetch", async ({ page }) => {
  await measureStudioNavigation(page, ownerEmail);
});

test("staff studio navigation reuses manage-clients data and opening the bell does not refetch", async ({ page }) => {
  await measureStudioNavigation(page, staffEmail);
});

test("client opening the notification bell does not refetch immediately", async ({ page }) => {
  const notes: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/client/notifications" && request.method() === "GET") notes.push(url.pathname);
  });
  await signIn(page, "/client/login", clientEmail, password, "VIEW YOUR GALLERY", /\/client$/);
  await expect.poll(() => notes.length).toBeGreaterThan(0);
  const afterLogin = notes.length;
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText("E5 Nav Client 0")).toBeVisible();
  expect(notes.length).toBe(afterLogin);
});

test("manage-clients refresh shows a newly created client", async ({ page }) => {
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.getByRole("link", { name: "Manage Clients", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/manage-clients$/);
  const ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/clients", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: `E5 Refresh ${stamp}`, email: `e5-refresh-${stamp}@dusk-dawn-test.example`, phone: "9000000001" }),
  });
  expect(created.status).toBe(200);
  const body = (await created.json()) as { client?: { id?: string } };
  await page.reload();
  await expect(page.getByText(`E5 Refresh ${stamp}`)).toBeVisible();
  if (body.client?.id) await deletePortalUser(body.client.id);
});
