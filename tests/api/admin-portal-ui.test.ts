import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let ownerToken = "";

beforeAll(async () => {
  ownerId = await createPortalUser({
    email: `portal-ui-owner-${stamp}@dusk-dawn-test.example`,
    role: "owner",
    name: "Portal UI Owner",
  });
  ownerToken = await emulatorToken(ownerId);
});

afterAll(async () => {
  if (ownerId) await deletePortalUser(ownerId);
});

describe("admin portal missing records", () => {
  it("returns a not-found enquiry instead of a generic failure", async () => {
    const missing = await api("/api/admin/enquiries/does-not-exist", ownerToken);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "Enquiry not found." });

    const update = await api("/api/admin/enquiries/does-not-exist", ownerToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "contacted", internalNotes: "No record" }),
    });
    expect(update.status).toBe(404);
    expect(await update.json()).toEqual({ error: "Enquiry not found." });
  });

  it("returns a not-found album and gallery", async () => {
    const album = await api("/api/admin/albums/does-not-exist", ownerToken);
    expect(album.status).toBe(404);
    expect(await album.json()).toEqual({ error: "Album was not found." });

    const gallery = await api("/api/admin/manage-clients/does-not-exist/events/does-not-exist", ownerToken);
    expect(gallery.status).toBe(404);
    expect(await gallery.json()).toEqual({ error: "Event was not found." });
  });
});
