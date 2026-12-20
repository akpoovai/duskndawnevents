import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const ownerEmail = `production-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `production-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `production-client-${stamp}@dusk-dawn-test.example`;

let ownerId = "";
let staffId = "";
let clientId = "";
let ownerToken = "";
let staffToken = "";
let clientToken = "";
let eventId = "";
let albumId = "";
let pageId = "";
let pageKey = "";
let approvedAt = 0;
let downloadsEnabled: unknown;
let downloadPermissionStatus: unknown;
let productionNotes = 0;

function db() {
  return getFirestore(createAdminApp());
}

async function bodyOf<T>(response: Response, status: number): Promise<T> {
  if (response.status !== status) {
    const text = await response.text();
    expect(response.status, text.slice(0, 400)).toBe(status);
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

async function albumDoc() {
  const snap = await db().collection("albumProjects").doc(albumId).get();
  return (snap.data() ?? {}) as Record<string, unknown>;
}

async function productionNoteCount() {
  const notes = await db().collection("clientPortalNotifications").where("clientId", "==", clientId).get();
  return notes.docs.filter((doc) => String(doc.data().dedupeKey ?? "").startsWith(`production:${albumId}:`)).length;
}

async function setPageKey(key: string) {
  await db().collection("albumProjects").doc(albumId).collection("pages").doc(pageId).update({ imageKey: key });
}

describe("album production sequence", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Production Owner" });
    staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Production Staff" });
    clientId = await createPortalUser({ email: clientEmail, role: "client", name: "Production Client" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    clientToken = await emulatorToken(clientId);
    const gallery = await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId }), 200);
    eventId = gallery.event.id;
    const event = (await db().collection("events").doc(eventId).get()).data() ?? {};
    downloadsEnabled = event.downloadsEnabled ?? null;
    downloadPermissionStatus = event.downloadPermissionStatus ?? null;
    const created = await bodyOf<{ id: string }>(
      await post("/api/admin/albums", ownerToken, { clientId, eventId, title: `Production album ${stamp}` }),
      200,
    );
    albumId = created.id;
    const presigned = await bodyOf<{ pageId: string; key: string; revision: number }>(
      await post(`/api/admin/albums/${albumId}/pages`, ownerToken, { filename: "production-page.jpg", contentType: "image/jpeg", size: 1200 }),
      200,
    );
    pageId = presigned.pageId;
    pageKey = presigned.key;
    expect(
      (
        await post(`/api/admin/albums/${albumId}/pages`, ownerToken, {
          action: "complete",
          pageId,
          key: pageKey,
          filename: "production-page.jpg",
          contentType: "image/jpeg",
          revision: presigned.revision,
        })
      ).status,
    ).toBe(200);
    expect((await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "send_for_review" })).status).toBe(200);
    expect((await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId })).status).toBe(200);
    const approved = await bodyOf<{ finalApprovedAt: number; reviewStatus: string }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "final_approval" }),
      200,
    );
    approvedAt = approved.finalApprovedAt;
    expect(approved.reviewStatus).toBe("finally_approved");
  });

  afterAll(async () => {
    const database = db();
    if (albumId) {
      const pages = await database.collection("albumProjects").doc(albumId).collection("pages").get();
      await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
      await database.collection("albumProjects").doc(albumId).delete().catch(() => undefined);
    }
    if (clientId) {
      const activity = await database.collection("clients").doc(clientId).collection("activity").get();
      await Promise.all(activity.docs.map((doc) => doc.ref.delete()));
      const logs = await database.collection("activityLogs").where("clientId", "==", clientId).get();
      await Promise.all(logs.docs.map((doc) => doc.ref.delete()));
      const notes = await database.collection("clientPortalNotifications").where("clientId", "==", clientId).get();
      await Promise.all(notes.docs.map((doc) => doc.ref.delete()));
    }
    if (eventId) {
      const event = database.collection("events").doc(eventId);
      for (const collection of await event.listCollections()) {
        const snap = await collection.get();
        await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
      }
      await event.delete().catch(() => undefined);
    }
    await Promise.all([ownerId, staffId, clientId].filter(Boolean).map((id) => deletePortalUser(id)));
  });

  it("rejects skips, backward moves, duplicates, and unauthorized production changes", async () => {
    expect((await post(`/api/admin/albums/${albumId}/actions`, null, { action: "production", productionStatus: "sent_for_printing" })).status).toBe(401);
    expect((await post(`/api/admin/albums/${albumId}/actions`, clientToken, { action: "production", productionStatus: "sent_for_printing" })).status).toBe(403);
    const skip = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "printing" }),
      400,
    );
    expect(skip.error).toBe("Production can only move to the next stage.");
    const jump = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "production", productionStatus: "delivered" }),
      400,
    );
    expect(jump.error).toBe("Production can only move to the next stage.");
    const same = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "not_started" }),
      400,
    );
    expect(same.error).toBe("The album is already at this production stage.");
    const stored = await albumDoc();
    expect(stored.productionStatus).toBe("not_started");
    expect(stored.productionHistory).toEqual([]);
    expect(stored.finalApprovedAt).toBe(approvedAt);
    expect(stored.reviewStatus).toBe("finally_approved");
    expect(await productionNoteCount()).toBe(0);
  });

  it("records the next stage once, with the actor and timestamp", async () => {
    const before = Date.now();
    const moved = await bodyOf<{ productionStatus: string; productionHistory: { status: string; at: number; actorUid?: string }[] }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "sent_for_printing" }),
      200,
    );
    expect(moved.productionStatus).toBe("sent_for_printing");
    expect(moved.productionHistory).toHaveLength(1);
    expect(moved.productionHistory[0]?.status).toBe("sent_for_printing");
    expect(moved.productionHistory[0]?.actorUid).toBe(staffId);
    expect(moved.productionHistory[0]?.at).toBeGreaterThanOrEqual(before);
    productionNotes = await productionNoteCount();
    expect(productionNotes).toBe(1);
    const duplicate = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "production", productionStatus: "sent_for_printing" }),
      400,
    );
    expect(duplicate.error).toBe("The album is already at this production stage.");
    const stored = await albumDoc();
    expect(stored.productionHistory).toHaveLength(1);
    expect(await productionNoteCount()).toBe(productionNotes);
    const backward = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "not_started" }),
      400,
    );
    expect(backward.error).toBe("Production can only move to the next stage.");
    expect((await albumDoc()).productionStatus).toBe("sent_for_printing");
  });

  it("continues one stage at a time and blocks delivery when a page or its file is missing", async () => {
    const printing = await bodyOf<{ productionStatus: string; productionHistory: { actorUid?: string }[] }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "production", productionStatus: "printing" }),
      200,
    );
    expect(printing.productionStatus).toBe("printing");
    expect(printing.productionHistory.at(-1)?.actorUid).toBe(ownerId);
    const ready = await bodyOf<{ productionStatus: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "ready" }),
      200,
    );
    expect(ready.productionStatus).toBe("ready");

    await setPageKey("");
    const missingPage = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "production", productionStatus: "delivered" }),
      400,
    );
    expect(missingPage.error).toContain("missing its photograph");
    expect((await albumDoc()).productionStatus).toBe("ready");

    await setPageKey(`album-projects/${albumId}/pages/missing-${stamp}.jpg`);
    const missingFile = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "production", productionStatus: "delivered" }),
      400,
    );
    expect(missingFile.error).toContain("could not be found in storage");
    expect((await albumDoc()).productionStatus).toBe("ready");

    await setPageKey(`dusk-r2-mock/timeout/delivery-${stamp}.jpg`);
    const timeout = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "delivered" }),
      503,
    );
    expect(timeout.error).toBe("The album images could not be verified. The album was not marked delivered.");
    expect((await albumDoc()).productionStatus).toBe("ready");

    await setPageKey(pageKey);
    const delivered = await bodyOf<{ productionStatus: string; reviewStatus: string; finalApprovedAt: number; productionHistory: { status: string; actorUid?: string }[] }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "production", productionStatus: "delivered" }),
      200,
    );
    expect(delivered.productionStatus).toBe("delivered");
    expect(delivered.reviewStatus).toBe("finally_approved");
    expect(delivered.finalApprovedAt).toBe(approvedAt);
    expect(delivered.productionHistory.map((row) => row.status)).toEqual(["sent_for_printing", "printing", "ready", "delivered"]);
    expect(delivered.productionHistory.at(-1)?.actorUid).toBe(ownerId);
    const again = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "production", productionStatus: "delivered" }),
      400,
    );
    expect(again.error).toBe("The album is already at this production stage.");
    expect((await albumDoc()).productionHistory).toHaveLength(4);
    const event = (await db().collection("events").doc(eventId).get()).data() ?? {};
    expect(event.downloadsEnabled ?? null).toBe(downloadsEnabled);
    expect(event.downloadPermissionStatus ?? null).toBe(downloadPermissionStatus);
    const deliveredNotes = (await db().collection("clientPortalNotifications").where("clientId", "==", clientId).get()).docs.filter(
      (doc) => doc.data().type === "album_delivered",
    );
    expect(deliveredNotes).toHaveLength(1);
  });
});
