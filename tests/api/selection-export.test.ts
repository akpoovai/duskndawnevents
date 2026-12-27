import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { noteDisabledObject } from "../../app/lib/r2";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const eventId = `sel-export-event-${stamp}`;
const otherEventId = `sel-export-event-b-${stamp}`;
const assetA = `00000000-0000-4000-8000-${String(stamp).slice(-12).padStart(12, "0")}`;
const assetB = `00000000-0000-4000-8001-${String(stamp).slice(-12).padStart(12, "0")}`;

let staffId = "";
let clientId = "";
let otherClientId = "";
let staffToken = "";
let clientToken = "";

beforeAll(async () => {
  staffId = await createPortalUser({ email: `staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Export Staff" });
  clientId = await createPortalUser({ email: `client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Export Client" });
  otherClientId = await createPortalUser({ email: `other-${stamp}@dusk-dawn-test.example`, role: "client", name: "Other Client" });
  staffToken = await emulatorToken(staffId);
  clientToken = await emulatorToken(clientId);

  const db = getFirestore(createAdminApp());
  const now = Date.now();
  const baseEvent = {
    name: "Export Gallery",
    type: "Wedding",
    date: "2026-12-01",
    status: "client_selection",
    selectionsLocked: true,
    selectionEnabled: true,
    selectionLimit: 20,
    favouriteLimit: 20,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("clients").doc(clientId).set({ name: "Export Client", email: `client-${stamp}@dusk-dawn-test.example`, status: "active", createdAt: now, updatedAt: now });
  await db.collection("clients").doc(otherClientId).set({ name: "Other Client", email: `other-${stamp}@dusk-dawn-test.example`, status: "active", createdAt: now, updatedAt: now });

  await db.collection("events").doc(eventId).set({
    ...baseEvent,
    clientId,
    clientName: "Export Client",
    mediaCount: 2,
    selectionCount: 2,
  });
  await db.collection("events").doc(otherEventId).set({
    ...baseEvent,
    clientId: otherClientId,
    clientName: "Other Client",
    name: "Other Gallery",
    selectionCount: 0,
    mediaCount: 0,
  });

  const keyA = `events/${eventId}/originals/${assetA}.jpg`;
  const keyB = `events/${eventId}/originals/${assetB}.jpg`;
  noteDisabledObject(keyA, { size: 128, contentType: "image/jpeg", mode: "ok" });
  noteDisabledObject(keyB, { size: 64, contentType: "image/jpeg", mode: "ok" });

  const asset = {
    status: "completed",
    contentType: "image/jpeg",
    subGalleryId: "main",
    createdAt: now,
  };
  await db.collection("events").doc(eventId).collection("assets").doc(assetA).set({ ...asset, key: keyA, size: 128, originalFilename: "photo.jpg" });
  await db.collection("events").doc(eventId).collection("assets").doc(assetB).set({ ...asset, key: keyB, size: 64, originalFilename: "second.jpg" });
  await db.collection("events").doc(eventId).collection("selections").doc(assetA).set({ clientId, selectedAt: now - 1000 });
  await db.collection("events").doc(eventId).collection("selections").doc(assetB).set({ clientId, selectedAt: now });
});

afterAll(async () => {
  const db = getFirestore(createAdminApp());
  for (const id of [eventId, otherEventId]) {
    const sub = await db.collection("events").doc(id).collection("selections").listDocuments();
    const assets = await db.collection("events").doc(id).collection("assets").listDocuments();
    await Promise.all([...sub, ...assets].map((doc) => doc.delete()));
    await db.collection("events").doc(id).delete().catch(() => undefined);
  }
  await Promise.all([staffId, clientId, otherClientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("selected photo ZIP export", () => {
  it("rejects unauthenticated export", async () => {
    const response = await api(`/api/admin/manage-clients/${clientId}/events/${eventId}/selections/export`, null);
    expect(response.status).toBe(401);
  });

  it("rejects client export", async () => {
    const response = await api(`/api/admin/manage-clients/${clientId}/events/${eventId}/selections/export`, clientToken);
    expect(response.status).toBe(403);
  });

  it("rejects export when the client does not own the event", async () => {
    const response = await api(`/api/admin/manage-clients/${otherClientId}/events/${eventId}/selections/export`, staffToken);
    expect(response.status).toBe(404);
  });

  it("returns ZIP bytes for every selected photo", async () => {
    const response = await api(`/api/admin/manage-clients/${clientId}/events/${eventId}/selections/export`, staffToken);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/zip");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes.length).toBeGreaterThan(100);
  });

  it("reports empty selections clearly", async () => {
    const response = await api(`/api/admin/manage-clients/${otherClientId}/events/${otherEventId}/selections/export`, staffToken);
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toMatch(/no selected photos/i);
  });
});