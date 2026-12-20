import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let staffId = "";
let otherStaffId = "";
let clientId = "";
let ownerToken = "";
let staffToken = "";
let clientToken = "";
let eventId = "";

function db() {
  return getFirestore(createAdminApp());
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `assign-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Assign Owner" });
  staffId = await createPortalUser({ email: `assign-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Assign Staff" });
  otherStaffId = await createPortalUser({ email: `assign-other-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Other Assign Staff" });
  clientId = await createPortalUser({ email: `assign-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Assign Client" });
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  clientToken = await emulatorToken(clientId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId }),
  });
  const body = (await created.json()) as { event?: { id?: string } };
  if (!created.ok || !body.event?.id) throw new Error(`Could not prepare the assignment gallery. Status ${created.status}.`);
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
  }
  await Promise.all([ownerId, staffId, otherStaffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("owner staff assignment", () => {
  it("lets the owner list staff and keeps staff, clients, and signed-out callers out", async () => {
    const owner = await api(`/api/admin/events/${eventId}/members`, ownerToken);
    const ownerBody = (await owner.json()) as { available?: { uid: string }[]; assigned?: unknown[] };
    expect(owner.status).toBe(200);
    expect(ownerBody.available?.some((account) => account.uid === staffId)).toBe(true);
    expect((await api(`/api/admin/events/${eventId}/members`, staffToken)).status).toBe(403);
    expect((await api(`/api/admin/events/${eventId}/members`, clientToken)).status).toBe(403);
    expect((await api(`/api/admin/events/${eventId}/members`, null)).status).toBe(401);
  });

  it("lets the owner assign and remove staff without changing upload rules", async () => {
    const assigned = await api(`/api/admin/events/${eventId}/members/${staffId}`, ownerToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(assigned.status).toBe(200);
    const listed = (await (await api(`/api/admin/events/${eventId}/members`, ownerToken)).json()) as {
      assigned?: { uid: string }[];
      available?: { uid: string }[];
    };
    expect(listed.assigned?.some((member) => member.uid === staffId)).toBe(true);
    expect(listed.available?.some((account) => account.uid === staffId)).toBe(false);

    const upload = await api("/api/uploads", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId,
        idempotencyKey: `assigned-ui-${stamp}`,
        filename: "photo.jpg",
        contentType: "image/jpeg",
        contentLength: 1200,
        subGalleryId: "main",
      }),
    });
    expect(upload.status).toBe(200);

    const staffAssign = await api(`/api/admin/events/${eventId}/members/${otherStaffId}`, staffToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(staffAssign.status).toBe(403);
    expect((await api(`/api/admin/events/${eventId}/members/${staffId}`, staffToken, { method: "DELETE" })).status).toBe(403);

    const removed = await api(`/api/admin/events/${eventId}/members/${staffId}`, ownerToken, { method: "DELETE" });
    expect(removed.status).toBe(200);
    const after = await api("/api/uploads", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId,
        idempotencyKey: `removed-ui-${stamp}`,
        filename: "photo.jpg",
        contentType: "image/jpeg",
        contentLength: 1200,
        subGalleryId: "main",
      }),
    });
    expect(after.status).toBe(403);
    expect((await db().collection("events").doc(eventId).collection("members").doc(staffId).get()).exists).toBe(false);
  });

  it("rejects assigning a client account", async () => {
    const response = await api(`/api/admin/events/${eventId}/members/${clientId}`, ownerToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(response.status).toBe(400);
    expect((await db().collection("events").doc(eventId).collection("members").doc(clientId).get()).exists).toBe(false);
  });
});
