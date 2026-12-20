import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let clientId = "";
let otherId = "";
let ownerToken = "";
let clientToken = "";
let otherToken = "";
let eventId = "";
let otherEventId = "";
let photoId = "";
let otherPhotoId = "";

function db() {
  return getFirestore(createAdminApp());
}

async function bodyOf<T>(response: Response, status: number): Promise<T> {
  if (response.status !== status) {
    const text = await response.text();
    expect(response.status, text.slice(0, 500)).toBe(status);
  }
  return response.json() as Promise<T>;
}

function post(path: string, token: string | null, payload: Record<string, unknown>) {
  return api(path, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function addPhoto(token: string, targetEventId: string, filename: string) {
  const started = await bodyOf<{ assetId: string }>(
    await post("/api/uploads", token, {
      eventId: targetEventId,
      idempotencyKey: crypto.randomUUID(),
      filename,
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: "main",
    }),
    200,
  );
  expect((await api(`/api/uploads/${started.assetId}/complete`, token, { method: "POST" })).status).toBe(200);
  return started.assetId;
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

describe("batched gallery previews", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `batch-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Batch Owner" });
    clientId = await createPortalUser({ email: `batch-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Batch Client" });
    otherId = await createPortalUser({ email: `batch-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "Batch Other" });
    ownerToken = await emulatorToken(ownerId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);
    eventId = (await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId }), 200)).event.id;
    otherEventId = (await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId: otherId }), 200)).event.id;
    photoId = await addPhoto(ownerToken, eventId, "batch.jpg");
    otherPhotoId = await addPhoto(ownerToken, otherEventId, "other.jpg");
  });

  afterAll(async () => {
    if (eventId) await deleteEventTree(eventId);
    if (otherEventId) await deleteEventTree(otherEventId);
    await Promise.all([ownerId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("returns authorised previews and hides another client's photograph", async () => {
    const own = await bodyOf<{ items: { assetId: string; preview?: string; contentType?: string; error?: string }[]; width: number }>(
      await post("/api/media/previews", clientToken, { assetIds: [photoId], width: 240 }),
      200,
    );
    expect(own.width).toBe(240);
    expect(own.items).toHaveLength(1);
    expect(own.items[0]?.assetId).toBe(photoId);
    expect(own.items[0]?.contentType).toMatch(/^image\//);
    expect(own.items[0]?.preview?.length).toBeGreaterThan(32);
    expect(JSON.stringify(own)).not.toContain("events/");
    expect(JSON.stringify(own)).not.toContain("uploadAssets");

    const mixed = await bodyOf<{ items: { assetId: string; preview?: string; error?: string }[] }>(
      await post("/api/media/previews", clientToken, { assetIds: [photoId, otherPhotoId], width: 240 }),
      200,
    );
    expect(mixed.items.find((item) => item.assetId === photoId)?.preview).toBeTruthy();
    expect(mixed.items.find((item) => item.assetId === otherPhotoId)).toEqual({
      assetId: otherPhotoId,
      error: "Media was not found.",
    });

    const other = await bodyOf<{ items: { assetId: string; error?: string }[] }>(
      await post("/api/media/previews", otherToken, { assetIds: [photoId], width: 240 }),
      200,
    );
    expect(other.items[0]).toEqual({ assetId: photoId, error: "Media was not found." });

    const unknown = await bodyOf<{ items: { assetId: string; error?: string }[] }>(
      await post("/api/media/previews", clientToken, { assetIds: ["missing-asset-id"], width: 240 }),
      200,
    );
    expect(unknown.items[0]).toEqual({ assetId: "missing-asset-id", error: "Media was not found." });

    expect((await post("/api/media/previews", null, { assetIds: [photoId], width: 240 })).status).toBe(401);
  });

  it("keeps individual preview, viewing, and download routes unchanged", async () => {
    const preview = await api(`/api/media/${photoId}?preview=1&w=640`, clientToken);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toMatch(/^image\//);

    const viewed = await bodyOf<{ url: string }>(await api(`/api/media/${photoId}`, clientToken), 200);
    expect(viewed.url).toContain("http://127.0.0.1:0/events/");

    expect((await api(`/api/media/${photoId}?download=1`, clientToken)).status).toBe(403);
    const studio = await bodyOf<{ url: string }>(await api(`/api/media/${photoId}?download=1`, ownerToken), 200);
    expect(studio.url).toContain("http://127.0.0.1:0/events/");
  });
});
