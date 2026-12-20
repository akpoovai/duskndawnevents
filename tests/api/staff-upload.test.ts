import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const eventA = `upload-a-${stamp}`;
const eventB = `upload-b-${stamp}`;
const createdEventIds: string[] = [];

let ownerId = "";
let staffId = "";
let otherStaffId = "";
let clientId = "";
let ownerToken = "";
let staffToken = "";
let otherStaffToken = "";
let clientToken = "";

function db() {
  return getFirestore(createAdminApp());
}

function uploadBody(eventId: string, key: string) {
  return JSON.stringify({
    eventId,
    idempotencyKey: key,
    filename: "photo.jpg",
    contentType: "image/jpeg",
    contentLength: 1200,
    subGalleryId: "main",
  });
}

async function upload(eventId: string, token: string | null, key: string) {
  return api("/api/uploads", token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: uploadBody(eventId, key),
  });
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `upload-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Upload Owner" });
  staffId = await createPortalUser({ email: `upload-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Assigned Staff" });
  otherStaffId = await createPortalUser({ email: `upload-other-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Other Staff" });
  clientId = await createPortalUser({ email: `upload-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Upload Client" });
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  otherStaffToken = await emulatorToken(otherStaffId);
  clientToken = await emulatorToken(clientId);
  const now = Date.now();
  const event = {
    name: "Upload gallery",
    clientId,
    clientName: "Upload Client",
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    selectionsLocked: false,
    createdAt: now,
    updatedAt: now,
  };
  await db().collection("events").doc(eventA).set(event);
  await db().collection("events").doc(eventB).set({ ...event, name: "Other gallery" });
  await db().collection("events").doc(eventA).collection("members").doc(staffId).set({
    role: "editor",
    createdAt: now,
  });
});

afterAll(async () => {
  const database = db();
  for (const eventId of [eventA, eventB, ...createdEventIds]) {
    for (const name of ["assets", "members", "uploadIdempotency", "albums", "subGalleries"]) {
      const refs = await database.collection("events").doc(eventId).collection(name).listDocuments();
      await Promise.all(refs.map((ref) => ref.delete()));
    }
    await database.collection("events").doc(eventId).delete().catch(() => undefined);
  }
  const uploads = await database.collection("uploadAssets").where("eventId", "in", [eventA, eventB, ...createdEventIds].slice(0, 10)).get();
  await Promise.all(uploads.docs.map((doc) => doc.ref.delete()));
  await Promise.all([ownerId, staffId, otherStaffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("staff upload authorization", () => {
  it("lets an owner upload without a membership document", async () => {
    const response = await upload(eventB, ownerToken, `owner-${stamp}`);
    const body = (await response.json()) as { url?: string; assetId?: string };
    expect(response.status).toBe(200);
    expect(body.url).toContain("http://127.0.0.1:3100/api/test-r2-upload/events/");
    expect((await db().collection("events").doc(eventB).collection("members").doc(ownerId).get()).exists).toBe(false);
    expect((await db().collection("events").doc(eventB).collection("assets").doc(String(body.assetId)).get()).exists).toBe(true);
  });

  it("lets assigned staff upload and keeps an existing assignment working", async () => {
    const response = await upload(eventA, staffToken, `assigned-${stamp}`);
    const body = (await response.json()) as { url?: string };
    expect(response.status).toBe(200);
    expect(body.url).toContain("http://127.0.0.1:3100/api/test-r2-upload/events/");
    expect((await db().collection("events").doc(eventA).collection("members").doc(staffId).get()).data()?.role).toBe("editor");
  });

  it("does not grant upload permission when a staff member opens an event", async () => {
    const opened = await api(`/api/admin/events/${eventB}`, otherStaffToken);
    expect(opened.status).toBe(200);
    expect((await db().collection("events").doc(eventB).collection("members").doc(otherStaffId).get()).exists).toBe(false);
    const response = await upload(eventB, otherStaffToken, `opened-${stamp}`);
    const body = (await response.json()) as { error?: string };
    expect(response.status).toBe(403);
    expect(body.error).toBe("Event upload access is required.");
    expect((await db().collection("events").doc(eventB).collection("members").doc(otherStaffId).get()).exists).toBe(false);
  });

  it("rejects an unassigned staff upload to another event", async () => {
    const response = await upload(eventA, otherStaffToken, `other-event-${stamp}`);
    expect(response.status).toBe(403);
    const assets = await db().collection("events").doc(eventA).collection("assets").where("idempotencyKey", "==", `other-event-${stamp}`).get();
    expect(assets.empty).toBe(true);
  });

  it("stops staff from assigning themselves", async () => {
    const response = await api(`/api/admin/events/${eventB}/members/${otherStaffId}`, otherStaffToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(response.status).toBe(403);
    expect((await db().collection("events").doc(eventB).collection("members").doc(otherStaffId).get()).exists).toBe(false);
  });

  it("lets an owner assign staff and then that staff can upload", async () => {
    const assigned = await api(`/api/admin/events/${eventB}/members/${otherStaffId}`, ownerToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(assigned.status).toBe(200);
    const response = await upload(eventB, otherStaffToken, `newly-assigned-${stamp}`);
    expect(response.status).toBe(200);
    const removed = await api(`/api/admin/events/${eventB}/members/${otherStaffId}`, ownerToken, { method: "DELETE" });
    expect(removed.status).toBe(200);
    const after = await upload(eventB, otherStaffToken, `after-removal-${stamp}`);
    expect(after.status).toBe(403);
  });

  it("rejects client and unauthenticated uploads", async () => {
    const client = await upload(eventA, clientToken, `client-${stamp}`);
    const anonymous = await upload(eventA, null, `anon-${stamp}`);
    expect(client.status).toBe(403);
    expect(anonymous.status).toBe(401);
  });

  it("keeps upload access for the staff member who creates an event", async () => {
    const created = await api("/api/admin/events", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clientId,
        name: `Created ${stamp}`,
        type: "Wedding",
        date: "2026-12-21",
        status: "enquiry",
        totalAmount: 0,
        advancePayment: 0,
        skipDefaultSubGallery: true,
      }),
    });
    const createdBody = (await created.json()) as { id?: string };
    expect(created.status).toBe(200);
    const eventId = String(createdBody.id);
    createdEventIds.push(eventId);
    expect((await db().collection("events").doc(eventId).collection("members").doc(staffId).get()).exists).toBe(true);
    const response = await upload(eventId, staffToken, `creator-${stamp}`);
    expect(response.status).toBe(200);
    const outsider = await upload(eventId, otherStaffToken, `outsider-${stamp}`);
    expect(outsider.status).toBe(403);
  });
});
