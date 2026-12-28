import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handlePlatform } from "../../app/lib/platform";
import { SESSION_REVOCATION_FAILED } from "../../app/lib/session-revocation";
import { revokeAuthenticatedSession } from "../../app/lib/studio/revoke-session";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";

let adminId = "";
let clientId = "";
let bystanderId = "";
let otherStaffId = "";
let ownerId = "";
let failureId = "";
let adminToken = "";
let clientToken = "";
let bystanderToken = "";
let otherStaffToken = "";
let ownerToken = "";
let failureToken = "";
const ownerEmail = `logout-owner-${stamp}@dusk-dawn-test.example`;

async function signInToken(email: string) {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test-only-api-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  if (!response.ok) throw new Error("The Auth emulator did not sign in the test user.");
  const body = (await response.json()) as { idToken?: string };
  if (!body.idToken) throw new Error("The Auth emulator did not return a test token.");
  return body.idToken;
}

async function logout(token: string | null, init?: RequestInit) {
  return api("/api/session/logout", token, { method: "POST", ...init });
}

beforeAll(async () => {
  adminId = await createPortalUser({ email: `logout-admin-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Logout Admin" });
  clientId = await createPortalUser({ email: `logout-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Logout Client" });
  bystanderId = await createPortalUser({ email: `logout-bystander-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Logout Bystander" });
  otherStaffId = await createPortalUser({ email: `logout-other-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Logout Other" });
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Logout Owner" });
  failureId = await createPortalUser({ email: `logout-failure-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Logout Failure" });
  adminToken = await emulatorToken(adminId);
  clientToken = await emulatorToken(clientId);
  bystanderToken = await emulatorToken(bystanderId);
  otherStaffToken = await emulatorToken(otherStaffId);
  ownerToken = await emulatorToken(ownerId);
  failureToken = await emulatorToken(failureId);
});

afterAll(async () => {
  await Promise.all([adminId, clientId, bystanderId, otherStaffId, ownerId, failureId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("logout token revocation", () => {
  it("rejects a copied admin token after logout", async () => {
    const before = await api("/api/admin/clients", adminToken);
    expect(before.status).toBe(200);
    const response = await logout(adminToken);
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(text.length).toBeLessThan(80);
    expect(JSON.parse(text)).toEqual({ revoked: true });
    const session = await api("/api/session", adminToken);
    const clients = await api("/api/admin/clients", adminToken);
    expect(session.status).toBe(401);
    expect(clients.status).toBe(401);
  });

  it("rejects a copied client token after logout", async () => {
    const before = await api("/api/client/home", clientToken);
    expect(before.status).toBe(200);
    const response = await logout(clientToken, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid: bystanderId }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ revoked: true });
    const session = await api("/api/session", clientToken);
    const home = await api("/api/client/home", clientToken);
    const bystander = await api("/api/admin/clients", bystanderToken);
    expect(session.status).toBe(401);
    expect(home.status).toBe(401);
    expect(bystander.status).toBe(200);
  });

  it("leaves every session unchanged when logout has no token", async () => {
    const response = await logout(null, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid: bystanderId }),
    });
    const queried = await api(`/api/session/logout?uid=${bystanderId}`, null, { method: "POST" });
    expect(response.status).toBe(401);
    expect(queried.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Missing or invalid authorization token." });
    const bystander = await api("/api/session", bystanderToken);
    expect(bystander.status).toBe(200);
  });

  it("revokes only the authenticated account", async () => {
    const response = await logout(otherStaffToken, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid: bystanderId }),
    });
    expect(response.status).toBe(200);
    const staff = await api("/api/admin/clients", otherStaffToken);
    const bystander = await api("/api/admin/clients", bystanderToken);
    const owner = await api("/api/session", ownerToken);
    expect(staff.status).toBe(401);
    expect(bystander.status).toBe(200);
    expect(owner.status).toBe(200);
  });

  it("does not report success when revocation fails", async () => {
    let revokedUid = "";
    const response = await handlePlatform(new Request("http://127.0.0.1/api/session/logout"), () =>
      revokeAuthenticatedSession(
        new Request(`http://127.0.0.1:3100/api/session/logout?uid=${bystanderId}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${failureToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ uid: bystanderId }),
        }),
        async (uid) => {
          revokedUid = uid;
          throw new Error("revocation backend unavailable");
        },
      ),
    );
    const text = await response.text();
    expect(response.status).toBe(503);
    expect(text.length).toBeLessThan(180);
    expect(JSON.parse(text)).toEqual({ error: SESSION_REVOCATION_FAILED });
    expect(revokedUid).toBe(failureId);
    const session = await api("/api/session", failureToken);
    const bystander = await api("/api/session", bystanderToken);
    expect(session.status).toBe(200);
    expect(bystander.status).toBe(200);
  });

  it("accepts a new login after logout", async () => {
    const response = await logout(ownerToken);
    expect(response.status).toBe(200);
    const revoked = await api("/api/admin/clients", ownerToken);
    expect(revoked.status).toBe(401);
    const fresh = await signInToken(ownerEmail);
    const session = await api("/api/session", fresh);
    const clients = await api("/api/admin/clients", fresh);
    expect(session.status).toBe(200);
    const body = (await session.json()) as { role?: string; uid?: string };
    expect(body.role).toBe("owner");
    expect(body.uid).toBe(ownerId);
    expect(clients.status).toBe(200);
  });
});
