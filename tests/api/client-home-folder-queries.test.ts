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
let primaryEventId = "";
let laterEventId = "";
let cancelledEventId = "";
let archivedEventId = "";
let otherEventIds: string[] = [];
let receptionId = "";
let ceremonyId = "";
const receptionNames: string[] = [];
const ceremonyNames: string[] = [];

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

async function createEvent(client: string, name: string, date: string, status = "upcoming") {
  const created = await bodyOf<{ id: string }>(
    await post("/api/admin/events", ownerToken, { clientId: client, name, type: "Wedding", date, status }),
    200,
  );
  return created.id;
}

async function createFolder(eventId: string, name: string) {
  const created = await bodyOf<{ id: string }>(await post(`/api/admin/events/${eventId}/sub-galleries`, ownerToken, { name }), 200);
  return created.id;
}

async function uploadPhoto(eventId: string, subGalleryId: string, filename: string, complete = true) {
  const started = await bodyOf<{ assetId: string }>(
    await post("/api/uploads", ownerToken, {
      eventId,
      idempotencyKey: crypto.randomUUID(),
      filename,
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId,
    }),
    200,
  );
  if (complete) expect((await api(`/api/uploads/${started.assetId}/complete`, ownerToken, { method: "POST" })).status).toBe(200);
  return started.assetId;
}

async function deleteEventTree(eventId: string) {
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

describe("client home and folder gallery queries", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `e4-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "E4 Owner" });
    clientId = await createPortalUser({ email: `e4-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "E4 Client" });
    otherId = await createPortalUser({ email: `e4-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "E4 Other" });
    ownerToken = await emulatorToken(ownerId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);

    primaryEventId = await createEvent(clientId, "E4 Primary", "2026-12-20");
    laterEventId = await createEvent(clientId, "E4 Later", "2026-12-28");
    cancelledEventId = await createEvent(clientId, "E4 Cancelled", "2026-12-30", "cancelled");
    archivedEventId = await createEvent(clientId, "E4 Archived", "2026-12-18");
    expect((await post(`/api/admin/events/${archivedEventId}/archive`, ownerToken, { archived: true })).status).toBe(200);
    await db().collection("events").doc(primaryEventId).update({ createdAt: 1000 });
    await db().collection("events").doc(laterEventId).update({ createdAt: 2000 });

    otherEventIds = [
      await createEvent(otherId, "E4 Other A", "2026-12-21"),
      await createEvent(otherId, "E4 Other B", "2026-12-22"),
      await createEvent(otherId, "E4 Other C", "2026-12-23"),
    ];

    receptionId = await createFolder(primaryEventId, "Reception");
    ceremonyId = await createFolder(primaryEventId, "Ceremony");
    for (let index = 0; index < 8; index += 1) {
      const filename = `reception-${String(index).padStart(2, "0")}.jpg`;
      receptionNames.push(filename);
      await uploadPhoto(primaryEventId, receptionId, filename);
    }
    for (let index = 0; index < 5; index += 1) {
      const filename = `ceremony-${String(index).padStart(2, "0")}.jpg`;
      ceremonyNames.push(filename);
      await uploadPhoto(primaryEventId, ceremonyId, filename);
    }
    await uploadPhoto(primaryEventId, receptionId, "incomplete.jpg", false);
  });

  afterAll(async () => {
    await Promise.all(
      [primaryEventId, laterEventId, cancelledEventId, archivedEventId, ...otherEventIds].filter(Boolean).map((eventId) => deleteEventTree(eventId)),
    );
    await Promise.all([ownerId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("lists only the signed-in client's visible galleries in date order", async () => {
    const home = await bodyOf<{ galleries: { id: string; name: string; date: string }[] }>(await api("/api/client/home", clientToken), 200);
    expect(home.galleries.map((gallery) => gallery.id)).toEqual([laterEventId, primaryEventId]);
    expect(home.galleries.map((gallery) => gallery.name)).toEqual(["E4 Later", "E4 Primary"]);
    expect(home.galleries.some((gallery) => otherEventIds.includes(gallery.id))).toBe(false);

    const otherHome = await bodyOf<{ galleries: { id: string }[] }>(await api("/api/client/home", otherToken), 200);
    expect(otherHome.galleries.map((gallery) => gallery.id).sort()).toEqual([...otherEventIds].sort());
    expect(otherHome.galleries.some((gallery) => gallery.id === primaryEventId)).toBe(false);

    expect((await api("/api/client/home", null)).status).toBe(401);
    expect((await api("/api/client/home", ownerToken)).status).toBe(403);
  });

  it("returns unfiltered completed media and folder-scoped media in createdAt order", async () => {
    const unfiltered = await bodyOf<{ media: { filename: string; subGalleryId?: string }[]; subGalleries: { name: string }[] }>(
      await api(`/api/client/events/${primaryEventId}`, clientToken),
      200,
    );
    expect(unfiltered.subGalleries.map((folder) => folder.name)).toEqual(["Reception", "Ceremony"]);
    expect(unfiltered.media).toHaveLength(13);
    expect(unfiltered.media.map((item) => item.filename)).toEqual([
      ...ceremonyNames.slice().reverse(),
      ...receptionNames.slice().reverse(),
    ]);
    expect(unfiltered.media.some((item) => item.filename === "incomplete.jpg")).toBe(false);

    const reception = await bodyOf<{ media: { filename: string; subGalleryId?: string }[] }>(
      await api(`/api/client/events/${primaryEventId}?subGalleryId=${receptionId}`, clientToken),
      200,
    );
    expect(reception.media.map((item) => item.filename)).toEqual(receptionNames.slice().reverse());
    expect(reception.media.every((item) => item.subGalleryId === receptionId)).toBe(true);

    const ceremony = await bodyOf<{ media: { filename: string; subGalleryId?: string }[] }>(
      await api(`/api/client/events/${primaryEventId}?subGalleryId=${ceremonyId}`, clientToken),
      200,
    );
    expect(ceremony.media.map((item) => item.filename)).toEqual(ceremonyNames.slice().reverse());
    expect(ceremony.media.every((item) => item.subGalleryId === ceremonyId)).toBe(true);

    const staff = await bodyOf<{ media: { filename: string }[] }>(await api(`/api/admin/events/${primaryEventId}`, ownerToken), 200);
    expect(staff.media).toHaveLength(13);
  });

  it("blocks another client from the gallery and folder", async () => {
    expect((await api(`/api/client/events/${primaryEventId}`, otherToken)).status).toBe(404);
    expect((await api(`/api/client/events/${primaryEventId}?subGalleryId=${receptionId}`, otherToken)).status).toBe(404);
    expect((await api(`/api/client/events/${primaryEventId}`, null)).status).toBe(401);
  });
});
