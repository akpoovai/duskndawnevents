import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let clientId = "";
let ownerToken = "";
let clientToken = "";
let eventId = "";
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

describe("gallery thumbnail delivery", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `thumb-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Thumb Owner" });
    clientId = await createPortalUser({ email: `thumb-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Thumb Client" });
    ownerToken = await emulatorToken(ownerId);
    clientToken = await emulatorToken(clientId);
    const created = await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId }), 200);
    eventId = created.event.id;
    const started = await bodyOf<{ assetId: string }>(
      await post("/api/uploads", ownerToken, {
        eventId,
        idempotencyKey: `thumb-${stamp}`,
        filename: "thumb.jpg",
        contentType: "image/jpeg",
        contentLength: 1200,
        subGalleryId: "main",
      }),
      200,
    );
    expect((await api(`/api/uploads/${started.assetId}/complete`, ownerToken, { method: "POST" })).status).toBe(200);
    photoId = started.assetId;
  });

  afterAll(async () => {
    if (eventId) {
      const ref = db().collection("events").doc(eventId);
      const collections = await ref.listCollections();
      for (const collection of collections) {
        const snap = await collection.get();
        await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
      }
      await ref.delete().catch(() => undefined);
      if (photoId) await db().collection("uploadAssets").doc(photoId).delete().catch(() => undefined);
    }
    await Promise.all([ownerId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("returns a resized thumbnail without changing original viewing or download URLs", async () => {
    const thumb = await api(`/api/media/${photoId}?preview=1&w=240`, clientToken);
    expect(thumb.status, await thumb.clone().text()).toBe(200);
    expect(thumb.headers.get("content-type")).toMatch(/^image\//);
    expect(thumb.headers.get("x-lightbox-preview")).toBe("resized");
    expect(thumb.headers.get("x-lightbox-width")).toBe("240");
    const bytes = Buffer.from(await thumb.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(32);
    expect(bytes.byteLength).toBeLessThan(80_000);

    const viewed = await bodyOf<{ url: string }>(await api(`/api/media/${photoId}`, clientToken), 200);
    expect(viewed.url).toContain("http://127.0.0.1:0/events/");
    expect(viewed.url).not.toContain("preview=1");

    const denied = await api(`/api/media/${photoId}?download=1`, clientToken);
    expect(denied.status).toBe(403);

    const studioView = await bodyOf<{ url: string }>(await api(`/api/media/${photoId}`, ownerToken), 200);
    expect(studioView.url).toContain("http://127.0.0.1:0/events/");
    expect(studioView.url).not.toContain("preview=1");

    const studio = await bodyOf<{ url: string }>(await api(`/api/media/${photoId}?download=1`, ownerToken), 200);
    expect(studio.url).toContain("http://127.0.0.1:0/events/");
    expect(studio.url).not.toContain("preview=1");
  });
});
