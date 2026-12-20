import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { isMissingStorageObject } from "../../app/lib/r2-delete";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const eventId = `photo-delete-${stamp}`;
const modes = ["ok", "missing", "fail", "timeout", "unrelated"] as const;

let ownerId = "";
let staffId = "";
let ownerToken = "";
let staffToken = "";

function assetId(mode: (typeof modes)[number]) {
  return `photo-${mode}-${stamp}`;
}

function storageKey(mode: (typeof modes)[number]) {
  return mode === "unrelated" ? `dusk-r2-mock/ok/unrelated-${stamp}.jpg` : `dusk-r2-mock/${mode}/${stamp}.jpg`;
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `photo-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Photo Owner" });
  staffId = await createPortalUser({ email: `photo-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Photo Staff" });
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  const db = getFirestore(createAdminApp());
  const now = Date.now();
  await db.collection("events").doc(eventId).set({
    name: "Photo deletion",
    clientId: ownerId,
    clientName: "Photo Owner",
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    selectionsLocked: false,
    selectionEnabled: true,
    mediaCount: modes.length,
    createdAt: now,
    updatedAt: now,
  });
  await Promise.all(
    modes.map((mode) =>
      db.collection("events").doc(eventId).collection("assets").doc(assetId(mode)).set({
        subGalleryId: "main",
        originalFilename: `${mode}.jpg`,
        contentType: "image/jpeg",
        size: 12,
        status: "completed",
        key: storageKey(mode),
        createdAt: now,
      }),
    ),
  );
});

afterAll(async () => {
  const db = getFirestore(createAdminApp());
  const assets = await db.collection("events").doc(eventId).collection("assets").listDocuments();
  await Promise.all(assets.map((doc) => doc.delete()));
  await db.collection("events").doc(eventId).delete().catch(() => undefined);
  await Promise.all([ownerId, staffId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function photoExists(mode: (typeof modes)[number]) {
  const snapshot = await getFirestore(createAdminApp()).collection("events").doc(eventId).collection("assets").doc(assetId(mode)).get();
  return snapshot.exists;
}

describe("photo deletion", () => {
  it("recognises a missing storage object and rejects an outage", () => {
    expect(isMissingStorageObject({ name: "NotFound", $metadata: { httpStatusCode: 404 } })).toBe(true);
    expect(isMissingStorageObject({ name: "NoSuchKey", $metadata: { httpStatusCode: 404 } })).toBe(true);
    expect(isMissingStorageObject({ name: "TimeoutError" })).toBe(false);
    expect(isMissingStorageObject({ name: "InternalError", $metadata: { httpStatusCode: 500 } })).toBe(false);
    expect(isMissingStorageObject(new Error("R2 is disabled in the test environment."))).toBe(false);
  });

  it("lets an owner delete a photo after the storage object is removed", async () => {
    const response = await api(`/api/admin/events/${eventId}/media/${assetId("ok")}`, ownerToken, { method: "DELETE" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    expect(await photoExists("ok")).toBe(false);
    expect(await photoExists("unrelated")).toBe(true);
  });

  it("lets an owner delete a photo whose storage object is already missing", async () => {
    const response = await api(`/api/admin/events/${eventId}/media/${assetId("missing")}`, ownerToken, { method: "DELETE" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    expect(await photoExists("missing")).toBe(false);
    expect(await photoExists("unrelated")).toBe(true);
  });

  it("keeps the photo record when storage fails", async () => {
    const response = await api(`/api/admin/events/${eventId}/media/${assetId("fail")}`, ownerToken, { method: "DELETE" });
    const body = (await response.json()) as { deleted?: boolean; error?: string };
    expect(response.status).toBe(503);
    expect(body.deleted).not.toBe(true);
    expect(body.error).toBe("The photo file could not be removed. The gallery record was kept.");
    expect(await photoExists("fail")).toBe(true);
    expect(await photoExists("unrelated")).toBe(true);
  });

  it("keeps the photo record when storage times out", async () => {
    const response = await api(`/api/admin/events/${eventId}/media/${assetId("timeout")}`, ownerToken, { method: "DELETE" });
    const body = (await response.json()) as { deleted?: boolean };
    expect(response.status).toBe(503);
    expect(body.deleted).not.toBe(true);
    expect(await photoExists("timeout")).toBe(true);
    expect(await photoExists("unrelated")).toBe(true);
  });

  it("rejects staff and unauthenticated deletes without changing the photo", async () => {
    const staff = await api(`/api/admin/events/${eventId}/media/${assetId("fail")}`, staffToken, { method: "DELETE" });
    const anonymous = await api(`/api/admin/events/${eventId}/media/${assetId("fail")}`, null, { method: "DELETE" });
    expect(staff.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(await photoExists("fail")).toBe(true);
    expect(await photoExists("unrelated")).toBe(true);
  });
});
