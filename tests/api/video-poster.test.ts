import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let staffId = "";
let clientId = "";
let otherId = "";
let ownerToken = "";
let staffToken = "";
let clientToken = "";
let otherToken = "";
let eventId = "";
let videoId = "";
let movId = "";
let photoId = "";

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

async function addAsset(filename: string, contentType: string, size: number) {
  const started = await bodyOf<{ assetId: string }>(
    await post("/api/uploads", ownerToken, {
      eventId,
      idempotencyKey: `${filename.replaceAll(".", "-")}-${stamp}`,
      filename,
      contentType,
      contentLength: size,
      subGalleryId: "main",
    }),
    200,
  );
  expect((await api(`/api/uploads/${started.assetId}/complete`, ownerToken, { method: "POST" })).status).toBe(200);
  return started.assetId;
}

describe("video poster delivery", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `poster-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Poster Owner" });
    staffId = await createPortalUser({ email: `poster-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Poster Staff" });
    clientId = await createPortalUser({ email: `poster-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Poster Client" });
    otherId = await createPortalUser({ email: `poster-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "Poster Other" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);
    eventId = (await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId }), 200)).event.id;
    photoId = await addAsset("still.jpg", "image/jpeg", 1200);
    videoId = await addAsset("clip.mp4", "video/mp4", 8_000_000);
    movId = await addAsset("clip.mov", "video/quicktime", 8_000_000);
  });

  afterAll(async () => {
    if (eventId) {
      const ref = db().collection("events").doc(eventId);
      const assets = await ref.collection("assets").get();
      await Promise.all(assets.docs.map((doc) => db().collection("uploadAssets").doc(doc.id).delete().catch(() => undefined)));
      const collections = await ref.listCollections();
      for (const collection of collections) {
        const snap = await collection.get();
        await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
      }
      await ref.delete().catch(() => undefined);
    }
    await Promise.all([ownerId, staffId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("returns a lightweight poster to the owning client, owner, and staff", async () => {
    for (const [assetId, token] of [
      [videoId, clientToken],
      [videoId, ownerToken],
      [movId, staffToken],
    ] as const) {
      const poster = await api(`/api/media/${assetId}?poster=1&w=240`, token);
      expect(poster.status, await poster.clone().text()).toBe(200);
      expect(poster.headers.get("content-type")).toBe("image/jpeg");
      expect(poster.headers.get("x-video-poster")).toBe("generated");
      expect(poster.headers.get("cache-control")).toBe("private, no-store");
      const bytes = Buffer.from(await poster.arrayBuffer());
      expect(bytes.byteLength).toBeGreaterThan(32);
      expect(bytes.byteLength).toBeLessThan(80_000);
    }
  });

  it("keeps original viewing and download URLs unchanged", async () => {
    const viewed = await bodyOf<{ url: string; contentType: string }>(await api(`/api/media/${videoId}`, clientToken), 200);
    expect(viewed.url).toContain("http://127.0.0.1:0/events/");
    expect(viewed.url).toContain(".mp4");
    expect(viewed.contentType).toBe("video/mp4");
    expect((await api(`/api/media/${videoId}?download=1`, clientToken)).status).toBe(403);
    const studio = await bodyOf<{ url: string }>(await api(`/api/media/${videoId}?download=1`, ownerToken), 200);
    expect(studio.url).toContain("http://127.0.0.1:0/events/");
    expect((await api(`/api/media/${videoId}?preview=1&w=240`, clientToken)).status).toBe(400);
    expect((await api(`/api/media/${photoId}?poster=1&w=240`, clientToken)).status).toBe(400);
  });

  it("rejects another client, unauthenticated requests, and missing videos", async () => {
    expect((await api(`/api/media/${videoId}?poster=1&w=240`, otherToken)).status).toBe(404);
    expect((await api(`/api/media/${videoId}?poster=1&w=240`, null)).status).toBe(401);
    expect((await api(`/api/media/${videoId}`, otherToken)).status).toBe(404);
    expect((await api("/api/media/missing-video?poster=1&w=240", clientToken)).status).toBe(404);
  });
});
