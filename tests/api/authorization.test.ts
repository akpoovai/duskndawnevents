import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const eventA = `authz-a-${stamp}`;
const eventB = `authz-b-${stamp}`;
const assetId = `authz-asset-${stamp}`;
const recordId = `authz-record-${stamp}`;

let ownerId = "";
let staffId = "";
let clientAId = "";
let clientBId = "";
let ownerToken = "";
let staffToken = "";
let clientAToken = "";
let clientBToken = "";

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Suite Owner" });
  staffId = await createPortalUser({ email: `staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Suite Staff" });
  clientAId = await createPortalUser({ email: `client-a-${stamp}@dusk-dawn-test.example`, role: "client", name: "Client A" });
  clientBId = await createPortalUser({ email: `client-b-${stamp}@dusk-dawn-test.example`, role: "client", name: "Client B" });
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  clientAToken = await emulatorToken(clientAId);
  clientBToken = await emulatorToken(clientBId);

  const db = getFirestore(createAdminApp());
  const now = Date.now();
  const event = {
    name: "Authz gallery",
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    selectionsLocked: false,
    selectionEnabled: true,
    selectionLimit: 10,
    favouriteLimit: 10,
    mediaCount: 1,
    totalAmount: 0,
    amountPaid: 0,
    galleryExpiryDate: "",
    archived: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection("events").doc(eventA).set({ ...event, clientId: clientAId, clientName: "Client A" });
  await db.collection("events").doc(eventB).set({ ...event, clientId: clientBId, clientName: "Client B", mediaCount: 0 });
  await db.collection("events").doc(eventA).collection("assets").doc(assetId).set({
    subGalleryId: "main",
    originalFilename: "probe.jpg",
    contentType: "image/jpeg",
    size: 12,
    status: "completed",
    key: `tests/${assetId}.jpg`,
    createdAt: now,
  });
  await db.collection("clientRecords").doc(recordId).set({
    name: "Authz record",
    status: "completed",
    createdAt: now,
    updatedAt: now,
  });
});

afterAll(async () => {
  const db = getFirestore(createAdminApp());
  for (const eventId of [eventA, eventB]) {
    const assets = await db.collection("events").doc(eventId).collection("assets").listDocuments();
    const albums = await db.collection("events").doc(eventId).collection("albums").listDocuments();
    const folders = await db.collection("events").doc(eventId).collection("subGalleries").listDocuments();
    await Promise.all([...assets, ...albums, ...folders].map((doc) => doc.delete()));
    await db.collection("events").doc(eventId).delete().catch(() => undefined);
  }
  await db.collection("clientRecords").doc(recordId).delete().catch(() => undefined);
  await Promise.all([ownerId, staffId, clientAId, clientBId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("authorization", () => {
  it("rejects unauthenticated requests", async () => {
    const clients = await api("/api/admin/clients", null);
    const gallery = await api(`/api/client/events/${eventA}`, null);
    const bad = await api("/api/admin/clients", "not-a-token");
    expect(clients.status).toBe(401);
    expect(gallery.status).toBe(401);
    expect(bad.status).toBe(401);
  });

  it("lets a client open only that client's gallery", async () => {
    const own = await api(`/api/client/events/${eventA}`, clientAToken);
    const other = await api(`/api/client/events/${eventB}`, clientAToken);
    const reverse = await api(`/api/client/events/${eventA}`, clientBToken);
    expect(own.status).toBe(200);
    const ownBody = (await own.json()) as { event?: { clientId?: string } };
    expect(ownBody.event?.clientId).toBe(clientAId);
    expect(other.status).toBe(404);
    expect(reverse.status).toBe(404);
  });

  it("lets staff read studio records and blocks owner-only client deletion", async () => {
    const clients = await api("/api/admin/clients", staffToken);
    const events = await api("/api/admin/events", staffToken);
    const media = await api(`/api/admin/events/${eventA}/media/${assetId}`, staffToken, { method: "DELETE" });
    const event = await api(`/api/admin/events/${eventA}`, staffToken, { method: "DELETE" });
    const records = await api("/api/admin/client-records", staffToken, { method: "DELETE" });
    const reset = await api(`/api/admin/clients/${clientAId}/reset-password`, staffToken, { method: "POST" });
    const permanent = await api(`/api/admin/clients/${clientAId}/permanent`, staffToken, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmName: "Client A" }),
    });
    const adminAsClient = await api("/api/admin/clients", clientAToken);

    expect(clients.status).toBe(200);
    expect(events.status).toBe(200);
    expect(media.status).toBe(403);
    expect([200, 503]).toContain(event.status);
    expect(records.status).toBe(403);
    expect(reset.status).toBe(403);
    expect(permanent.status).toBe(403);
    expect(adminAsClient.status).toBe(403);

    const db = getFirestore(createAdminApp());
    expect((await db.collection("events").doc(eventA).collection("assets").doc(assetId).get()).exists).toBe(true);
    if (event.status === 200) {
      expect((await db.collection("events").doc(eventA).get()).exists).toBe(false);
    } else {
      expect((await db.collection("events").doc(eventA).get()).exists).toBe(true);
    }
    expect((await db.collection("clientRecords").doc(recordId).get()).exists).toBe(true);
  });

  it("lets the owner delete disposable records and issue a reset link", async () => {
    const media = await api(`/api/admin/events/${eventA}/media/${assetId}`, ownerToken, { method: "DELETE" });
    const mediaBody = (await media.json()) as { deleted?: boolean; error?: string };
    expect(media.status).toBe(503);
    expect(mediaBody.deleted).not.toBe(true);
    expect(mediaBody.error).toBe("The photo file could not be removed. The gallery record was kept.");
    const kept = getFirestore(createAdminApp());
    expect((await kept.collection("events").doc(eventA).collection("assets").doc(assetId).get()).exists).toBe(true);

    const listed = await api("/api/admin/client-records?q=", ownerToken);
    const listedRows = (await listed.json()) as unknown[];
    const records = await api("/api/admin/client-records", ownerToken, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: `CLEAR ${Array.isArray(listedRows) ? listedRows.length : 0}` }),
    });
    const reset = await api(`/api/admin/clients/${clientAId}/reset-password`, ownerToken, { method: "POST" });
    const event = await api(`/api/admin/events/${eventA}`, ownerToken, { method: "DELETE" });
    const eventBody = (await event.json()) as { deleted?: boolean };
    expect(records.status).toBe(200);
    expect(reset.status).toBe(200);
    expect(event.status).toBe(503);
    expect(eventBody.deleted).not.toBe(true);

    const resetBody = (await reset.json()) as { resetLink?: string };
    expect(typeof resetBody.resetLink).toBe("string");
    expect(resetBody.resetLink).toContain("127.0.0.1:9099");

    const db = getFirestore(createAdminApp());
    expect((await db.collection("events").doc(eventA).collection("assets").doc(assetId).get()).exists).toBe(true);
    expect((await db.collection("events").doc(eventA).get()).exists).toBe(true);
    expect((await db.collection("clientRecords").doc(recordId).get()).exists).toBe(false);
  });
});
