import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let clientId = "";
let ownerToken = "";
let eventId = "";

function db() {
  return getFirestore(createAdminApp());
}

async function start(filename: string, contentLength: number, key: string) {
  return api("/api/uploads", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: key,
      filename,
      contentType: "image/jpeg",
      contentLength,
      subGalleryId: "main",
    }),
  });
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `reliability-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Reliability Owner" });
  clientId = await createPortalUser({ email: `reliability-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Reliability Client" });
  ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId }),
  });
  const body = (await created.json()) as { event?: { id?: string } };
  if (!created.ok || !body.event?.id) throw new Error(`Could not prepare the reliability gallery. Status ${created.status}.`);
  eventId = body.event.id;
});

afterAll(async () => {
  const database = db();
  if (eventId) {
    const event = database.collection("events").doc(eventId);
    const collections = await event.listCollections();
    for (const collection of collections) {
      const snap = await collection.get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
    await event.delete().catch(() => undefined);
    const uploads = await database.collection("uploadAssets").where("eventId", "==", eventId).get();
    await Promise.all(uploads.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all([ownerId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("isolated mocked R2 browser upload reliability", () => {
  it("accepts a local mocked PUT and completes the photograph", async () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const started = await start("put-photo.jpg", bytes.length, `put-${stamp}`);
    const body = (await started.json()) as { assetId?: string; url?: string };
    expect(started.status).toBe(200);
    expect(body.url).toBe(`http://127.0.0.1:3100/api/test-r2-upload/events/${eventId}/originals/${body.assetId}.jpg`);

    const put = await fetch(String(body.url), {
      method: "PUT",
      headers: { "content-type": "image/jpeg" },
      body: bytes,
    });
    expect(put.status).toBe(200);
    expect((await api(`/api/uploads/${body.assetId}/complete`, ownerToken, { method: "POST" })).status).toBe(200);
    expect((await db().collection("events").doc(eventId).collection("assets").doc(String(body.assetId)).get()).data()?.status).toBe("completed");
    expect((await fetch(String(body.url), { method: "HEAD" })).status).toBe(200);
  });

  it("rejects a mocked PUT after abort and leaves no storage object", async () => {
    const started = await start("abort-put.jpg", 4, `abort-put-${stamp}`);
    const body = (await started.json()) as { assetId?: string; url?: string };
    expect(started.status).toBe(200);
    expect((await fetch(String(body.url), { method: "HEAD" })).status).toBe(200);
    expect((await api(`/api/uploads/${body.assetId}/abort`, ownerToken, { method: "POST" })).status).toBe(200);
    expect((await db().collection("events").doc(eventId).collection("assets").doc(String(body.assetId)).get()).data()?.status).toBe("aborted");
    expect((await fetch(String(body.url), { method: "HEAD" })).status).toBe(404);

    const put = await fetch(String(body.url), {
      method: "PUT",
      headers: { "content-type": "image/jpeg" },
      body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    });
    expect(put.status).toBe(409);
    expect((await fetch(String(body.url), { method: "HEAD" })).status).toBe(404);
    expect((await api(`/api/uploads/${body.assetId}/complete`, ownerToken, { method: "POST" })).status).toBe(409);
  });

  it("creates independent assets for the same filename and bytes with different idempotency keys", async () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const first = await start("same-name.jpg", bytes.length, `dup-a-${stamp}`);
    const firstBody = (await first.json()) as { assetId?: string; url?: string };
    expect(first.status).toBe(200);

    const second = await start("same-name.jpg", bytes.length, `dup-b-${stamp}`);
    const secondBody = (await second.json()) as { assetId?: string; url?: string };
    expect(second.status).toBe(200);
    expect(secondBody.assetId).not.toBe(firstBody.assetId);
    expect(firstBody.url).not.toBe(secondBody.url);

    for (const body of [firstBody, secondBody]) {
      const put = await fetch(String(body.url), {
        method: "PUT",
        headers: { "content-type": "image/jpeg" },
        body: bytes,
      });
      expect(put.status).toBe(200);
      expect((await api(`/api/uploads/${body.assetId}/complete`, ownerToken, { method: "POST" })).status).toBe(200);
    }

    const firstKey = `events/${eventId}/originals/${firstBody.assetId}.jpg`;
    const secondKey = `events/${eventId}/originals/${secondBody.assetId}.jpg`;
    expect(firstKey).not.toBe(secondKey);
    expect((await fetch(`http://127.0.0.1:3100/api/test-r2-upload/${firstKey}`, { method: "HEAD" })).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:3100/api/test-r2-upload/${secondKey}`, { method: "HEAD" })).status).toBe(200);
  });
});
