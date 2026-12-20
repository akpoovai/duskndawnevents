import { expect, test, type Page } from "@playwright/test";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { SESSION_REVOCATION_FAILED } from "../../app/lib/session-revocation";
import { createPortalUser, deletePortalUser } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const adminEmail = `logout-browser-admin-${stamp}@dusk-dawn-test.example`;
const clientEmail = `logout-browser-client-${stamp}@dusk-dawn-test.example`;
const failedEmail = `logout-browser-failed-${stamp}@dusk-dawn-test.example`;
const created: string[] = [];

async function deletePrefix(prefix: string) {
  const auth = getAuth(createAdminApp());
  const db = getFirestore(createAdminApp());
  const listed = await auth.listUsers(1000);
  await Promise.all(
    listed.users
      .filter((user) => user.email?.startsWith(prefix))
      .map(async (user) => {
        await db.collection("users").doc(user.uid).delete().catch(() => undefined);
        await db.collection("clients").doc(user.uid).delete().catch(() => undefined);
        await auth.deleteUser(user.uid).catch(() => undefined);
      }),
  );
}

async function storedAuthUsers(page: Page) {
  return page.evaluate(async () => {
    const databases = indexedDB.databases ? await indexedDB.databases() : [];
    if (!databases.some((entry) => entry.name === "firebaseLocalStorageDb")) return 0;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("firebaseLocalStorageDb");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      if (!db.objectStoreNames.contains("firebaseLocalStorage")) return 0;
      return await new Promise<number>((resolve, reject) => {
        const request = db.transaction("firebaseLocalStorage", "readonly").objectStore("firebaseLocalStorage").getAll();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const rows = request.result as Array<{ value?: { uid?: string } }>;
          resolve(rows.filter((row) => row.value?.uid).length);
        };
      });
    } finally {
      db.close();
    }
  });
}

async function readLogout(page: Page) {
  const captured = { status: 0, raw: "" };
  await page.route("**/api/session/logout", async (route) => {
    const response = await route.fetch();
    captured.status = response.status();
    captured.raw = await response.text();
    await route.fulfill({ response, body: captured.raw });
  });
  return captured;
}

async function signIn(page: Page, path: string, email: string, submit: string, destination: RegExp) {
  await page.goto(path);
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: submit }).click();
  await expect(page).toHaveURL(destination);
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  expect(await storedAuthUsers(page)).toBeGreaterThan(0);
}

test.beforeAll(async () => {
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  await deletePrefix("logout-probe-");
  created.push(await createPortalUser({ email: adminEmail, role: "staff", name: "Browser Admin" }));
  created.push(await createPortalUser({ email: clientEmail, role: "client", name: "Browser Client" }));
  created.push(await createPortalUser({ email: failedEmail, role: "staff", name: "Browser Failure" }));
});

test.afterAll(async () => {
  await Promise.all(created.map((uid) => deletePortalUser(uid)));
});

test("admin logout clears the browser session and rejects the copied token", async ({ page }) => {
  let copied = "";
  page.on("request", (request) => {
    const header = request.headers().authorization;
    if (header?.startsWith("Bearer ") && request.url().includes("/api/session") && !request.url().includes("/logout")) {
      copied = header.slice("Bearer ".length);
    }
  });
  await signIn(page, "/admin/login", adminEmail, "SIGN IN", /\/admin\/create-gallery$/);
  const saved = copied;
  const captured = await readLogout(page);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(captured.status).toBe(200);
  expect(captured.raw.length).toBeLessThan(80);
  expect(JSON.parse(captured.raw)).toEqual({ revoked: true });
  expect(await storedAuthUsers(page)).toBe(0);
  await page.goto("/admin/create-gallery");
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(saved.length).toBeGreaterThan(20);
  const replay = await page.request.get("/api/admin/clients", {
    headers: { authorization: `Bearer ${saved}` },
  });
  expect(replay.status()).toBe(401);
});

test("client logout clears the browser session and rejects the copied token", async ({ page }) => {
  let copied = "";
  page.on("request", (request) => {
    const header = request.headers().authorization;
    if (header?.startsWith("Bearer ") && request.url().includes("/api/session") && !request.url().includes("/logout")) {
      copied = header.slice("Bearer ".length);
    }
  });
  await signIn(page, "/client/login", clientEmail, "VIEW YOUR GALLERY", /\/client$/);
  const saved = copied;
  const captured = await readLogout(page);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/client\/login$/);
  expect(captured.status).toBe(200);
  expect(captured.raw.length).toBeLessThan(80);
  expect(JSON.parse(captured.raw)).toEqual({ revoked: true });
  expect(await storedAuthUsers(page)).toBe(0);
  await page.goto("/client");
  await expect(page).toHaveURL(/\/client\/login$/);
  expect(saved.length).toBeGreaterThan(20);
  const replay = await page.request.get("/api/client/home", {
    headers: { authorization: `Bearer ${saved}` },
  });
  expect(replay.status()).toBe(401);
});

test("a failed revocation keeps the admin signed in", async ({ page }) => {
  await page.route("**/api/session/logout", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: SESSION_REVOCATION_FAILED }),
    });
  });
  await signIn(page, "/admin/login", failedEmail, "SIGN IN", /\/admin\/create-gallery$/);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.locator(".panel-error")).toHaveText(SESSION_REVOCATION_FAILED);
  await expect(page).toHaveURL(/\/admin\/create-gallery$/);
  await expect(page.getByRole("button", { name: "Log out" })).toBeEnabled();
  expect(await storedAuthUsers(page)).toBeGreaterThan(0);
});
