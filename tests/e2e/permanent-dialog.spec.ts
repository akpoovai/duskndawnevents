import { expect, test } from "@playwright/test";
import { createPortalUser, deletePortalUser } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `permanent-dialog-owner-${stamp}@dusk-dawn-test.example`;
const clientEmail = `permanent-dialog-client-${stamp}@dusk-dawn-test.example`;
const created: string[] = [];
let clientId = "";

test.beforeAll(async () => {
  created.push(await createPortalUser({ email: ownerEmail, role: "owner", name: "Dialog Owner" }));
  clientId = await createPortalUser({ email: clientEmail, role: "client", name: "Dialog Client" });
  created.push(clientId);
});

test.afterAll(async () => {
  await Promise.all(created.map((uid) => deletePortalUser(uid)));
});

test("the delete dialog says payments, activity, and documents stay", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email Address").fill(ownerEmail);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page).toHaveURL(/\/admin\/create-gallery$/);
  await page.goto(`/admin/manage-clients/${clientId}`);
  await page.getByRole("button", { name: "Delete client" }).click();
  await expect(page.getByRole("heading", { name: "Permanently delete client" })).toBeVisible();
  await expect(page.getByText("Payments, receipt files, activity, and client documents stay on record.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Permanently delete client" })).toHaveCount(0);
});
