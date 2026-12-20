import { expect, test, type Page } from "@playwright/test";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `assign-browser-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `assign-browser-staff-${stamp}@dusk-dawn-test.example`;
const staffName = "Browser Assign Staff";

let ownerId = "";
let staffId = "";
let clientId = "";
let eventId = "";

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
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Browser Assign Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: staffName });
  const ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Staff Assignment Client",
      email: `assign-browser-client-${stamp}@dusk-dawn-test.example`,
      phone: "9344131116",
    }),
  });
  const body = (await created.json()) as { client?: { id?: string }; event?: { id?: string } };
  if (!created.ok || !body.client?.id || !body.event?.id) {
    throw new Error(`Could not prepare the assignment gallery. Status ${created.status}.`);
  }
  clientId = body.client.id;
  eventId = body.event.id;
});

test.afterAll(async () => {
  if (eventId) {
    const event = getFirestore(createAdminApp()).collection("events").doc(eventId);
    const collections = await event.listCollections();
    for (const collection of collections) {
      const snap = await collection.get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
    await event.delete().catch(() => undefined);
  }
  await Promise.all([ownerId, staffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

test("owner can assign and remove staff from the gallery", async ({ page }) => {
  await signIn(page, "/admin/login", ownerEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await expect(page.getByRole("heading", { name: "Staff assignment", exact: true })).toBeVisible();
  await expect(page.getByText("Browser Assign Owner")).toBeVisible();
  await page.getByLabel("Assign staff").selectOption(staffId);
  await page.getByRole("button", { name: "Assign staff" }).click();
  await expect(page.getByText("Staff assigned to this event.")).toBeVisible();
  const staffRow = page.locator(".staff-assignment-list li", { hasText: staffName });
  await expect(staffRow).toBeVisible();

  const ownerToken = await emulatorToken(ownerId);
  const listed = await api(`/api/admin/events/${eventId}/members`, ownerToken);
  const listedBody = (await listed.json()) as { assigned?: { uid: string }[] };
  expect(listed.status).toBe(200);
  expect(listedBody.assigned?.some((member) => member.uid === staffId)).toBe(true);

  page.once("dialog", (dialog) => dialog.accept());
  await staffRow.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Staff removed from this event.")).toBeVisible();
  await expect(staffRow).toHaveCount(0);
});

test("staff cannot open the owner staff assignment controls", async ({ page }) => {
  await signIn(page, "/admin/login", staffEmail, password, "SIGN IN", /\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}/events/${eventId}`);
  await expect(page.getByRole("heading", { name: "Staff Assignment Client" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Staff assignment", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Assign staff" })).toHaveCount(0);
  const staffToken = await emulatorToken(staffId);
  expect((await api(`/api/admin/events/${eventId}/members`, staffToken)).status).toBe(403);
});
