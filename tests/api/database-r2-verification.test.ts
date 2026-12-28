import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const IMAGE_MAX = 50 * 1024 * 1024;

let ownerId = "";
let staffId = "";
let otherStaffId = "";
let clientId = "";
let otherClientId = "";
let ownerToken = "";
let staffToken = "";
let otherStaffToken = "";
let clientToken = "";
let otherClientToken = "";
let eventId = "";
let existingAssetId = "";
const uploadedIds: string[] = [];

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

async function startUpload(token: string, filename: string, contentLength: number, idempotencyKey: string) {
  return post("/api/uploads", token, {
    eventId,
    idempotencyKey,
    filename,
    contentType: "image/jpeg",
    contentLength,
    subGalleryId: "main",
  });
}

async function complete(token: string, assetId: string) {
  return api(`/api/uploads/${assetId}/complete`, token, { method: "POST" });
}

async function firestoreRest(path: string, token?: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  return fetch(`http://127.0.0.1:8080/v1/projects/dusk-dawn-test/databases/(default)/documents/${path}`, {
    ...init,
    headers,
  });
}

describe("database and mocked R2 verification", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `c26-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "C26 Owner" });
    staffId = await createPortalUser({ email: `c26-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "C26 Staff" });
    otherStaffId = await createPortalUser({ email: `c26-other-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "C26 Other Staff" });
    otherClientId = await createPortalUser({ email: `c26-other-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "C26 Other Client" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    otherStaffToken = await emulatorToken(otherStaffId);
    otherClientToken = await emulatorToken(otherClientId);

    const created = await bodyOf<{ client?: { id?: string }; event?: { id?: string } }>(
      await post("/api/admin/gallery-workflow", ownerToken, {
        name: "C26 Client",
        email: `c26-client-${stamp}@dusk-dawn-test.example`,
        phone: "9344131116",
      }),
      200,
    );
    if (!created.client?.id || !created.event?.id) throw new Error("Could not create the verification gallery.");
    clientId = created.client.id;
    clientToken = await emulatorToken(clientId);
    eventId = created.event.id;
    const member = await api(`/api/admin/events/${eventId}/members/${staffId}`, ownerToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(member.status).toBe(200);

    const started = await bodyOf<{ assetId: string }>(await startUpload(ownerToken, "existing.jpg", 1200, `existing-${stamp}`), 200);
    existingAssetId = started.assetId;
    expect((await complete(ownerToken, existingAssetId)).status).toBe(200);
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
    await Promise.all([ownerId, staffId, otherStaffId, clientId, otherClientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("records the composite indexes required by current queries", () => {
    const indexes = JSON.parse(readFileSync("firestore.indexes.json", "utf8")) as {
      indexes: Array<{ collectionGroup: string; fields: Array<{ fieldPath: string; order: string }> }>;
    };
    const keys = indexes.indexes.map((index) => `${index.collectionGroup}:${index.fields.map((field) => `${field.fieldPath}:${field.order}`).join(",")}`);
    expect(keys).toEqual(expect.arrayContaining([
      "assets:status:ASCENDING,subGalleryId:ASCENDING",
      "clientPortalNotifications:clientId:ASCENDING,createdAt:DESCENDING",
      "clientPortalNotifications:clientId:ASCENDING,dedupeKey:ASCENDING",
      "clientPortalNotifications:clientId:ASCENDING,read:ASCENDING",
      "adminNotifications:reminderId:ASCENDING,notifyAt:ASCENDING",
    ]));
  });

  it("denies client SDK Firestore reads and writes", async () => {
    const unauthenticated = await firestoreRest("users");
    expect(unauthenticated.status).toBe(403);
    const clientRead = await firestoreRest(`events/${eventId}`, clientToken);
    expect(clientRead.status).toBe(403);
    const staffWrite = await firestoreRest("events", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fields: { name: { stringValue: "blocked" } } }),
    });
    expect(staffWrite.status).toBe(403);
  });

  it("runs the composite notification and folder queries on the emulator", async () => {
    await db().collection("clientPortalNotifications").add({
      clientId,
      albumId: "album",
      type: "review",
      title: "Ready",
      message: "Please review",
      href: "/client",
      dedupeKey: `c26-${stamp}`,
      read: false,
      createdAt: Date.now(),
    });
    const listed = await db().collection("clientPortalNotifications").where("clientId", "==", clientId).orderBy("createdAt", "desc").limit(50).get();
    const deduped = await db().collection("clientPortalNotifications").where("clientId", "==", clientId).where("dedupeKey", "==", `c26-${stamp}`).limit(1).get();
    const unread = await db().collection("clientPortalNotifications").where("clientId", "==", clientId).where("read", "==", false).get();
    const folder = await db().collection("events").doc(eventId).collection("assets").where("status", "==", "completed").where("subGalleryId", "==", "main").get();
    const reminder = await db().collection("adminNotifications").where("reminderId", "==", "missing").where("notifyAt", "==", 1).limit(1).get();
    expect(listed.size).toBeGreaterThan(0);
    expect(deduped.size).toBe(1);
    expect(unread.size).toBeGreaterThan(0);
    expect(folder.docs.some((doc) => doc.id === existingAssetId)).toBe(true);
    expect(reminder.empty).toBe(true);
    await Promise.all(listed.docs.filter((doc) => doc.data().dedupeKey === `c26-${stamp}`).map((doc) => doc.ref.delete()));
  });

  it("keeps Owner, Staff, and Client gallery permissions separate", async () => {
    expect((await api(`/api/admin/events/${eventId}`, ownerToken)).status).toBe(200);
    expect((await api(`/api/admin/events/${eventId}`, staffToken)).status).toBe(200);
    expect((await api(`/api/admin/events/${eventId}`, otherStaffToken)).status).toBe(200);
    expect((await api(`/api/admin/events/${eventId}`, clientToken)).status).toBe(403);
    expect((await api(`/api/client/events/${eventId}`, clientToken)).status).toBe(200);
    expect((await api(`/api/client/events/${eventId}`, otherClientToken)).status).toBe(404);
    expect((await api(`/api/client/events/${eventId}`, ownerToken)).status).toBe(403);
    expect((await startUpload(otherStaffToken, "blocked.jpg", 1200, `blocked-${stamp}`)).status).toBe(403);
    expect((await startUpload(clientToken, "client.jpg", 1200, `client-${stamp}`)).status).toBe(403);
    expect((await api(`/api/media/${existingAssetId}`, otherClientToken)).status).toBe(404);
    expect((await api(`/api/media/${existingAssetId}?preview=1&w=240`, otherClientToken)).status).toBe(404);
    expect((await api(`/api/admin/events/${eventId}/media/${existingAssetId}`, staffToken, { method: "DELETE" })).status).toBe(200);
  });

  it("uploads multiple photographs into the existing gallery without duplicates", async () => {
    const names = ["one.jpg", "two.jpg", "three.jpg"];
    for (const [index, filename] of names.entries()) {
      const started = await bodyOf<{ assetId: string; url?: string }>(
        await startUpload(staffToken, filename, 1400 + index, `multi-${index}-${stamp}`),
        200,
      );
      uploadedIds.push(started.assetId);
      expect(started.url).toContain("http://127.0.0.1:3100/api/test-r2-upload/events/");
      expect((await complete(staffToken, started.assetId)).status).toBe(200);
      const again = await bodyOf<{ assetId: string }>(await startUpload(staffToken, filename, 1400 + index, `multi-${index}-${stamp}`), 200);
      expect(again.assetId).toBe(started.assetId);
    }

    const assets = await db().collection("events").doc(eventId).collection("assets").where("status", "==", "completed").get();
    const ids = assets.docs.map((doc) => doc.id);
    expect(ids).toEqual(expect.arrayContaining([existingAssetId, ...uploadedIds]));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => uploadedIds.includes(id))).toHaveLength(3);

    const gallery = await bodyOf<{ media: { assetId: string }[] }>(await api(`/api/client/events/${eventId}`, clientToken), 200);
    expect(gallery.media.map((item) => item.assetId)).toEqual(expect.arrayContaining([existingAssetId, ...uploadedIds]));
    const preview = await api(`/api/media/${uploadedIds[0]}?preview=1&w=240`, clientToken);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toContain("image/jpeg");
    const viewed = await bodyOf<{ url: string }>(await api(`/api/media/${uploadedIds[0]}`, clientToken), 200);
    expect(viewed.url).toContain("http://127.0.0.1:0/events/");
    expect((await api(`/api/media/${uploadedIds[0]}?download=1`, clientToken)).status).toBe(403);
    expect((await api(`/api/media/${uploadedIds[0]}?download=1`, ownerToken)).status).toBe(200);
  });

  it("accepts a maximum-size image declaration and rejects an oversized file", async () => {
    const large = await bodyOf<{ assetId: string; mode?: string }>(
      await startUpload(ownerToken, "large.jpg", IMAGE_MAX, `large-${stamp}`),
      200,
    );
    expect(large.mode).toBe("single");
    expect((await complete(ownerToken, large.assetId)).status).toBe(200);
    uploadedIds.push(large.assetId);
    const oversized = await startUpload(ownerToken, "too-big.jpg", IMAGE_MAX + 1, `too-big-${stamp}`);
    expect(oversized.status).toBe(400);
    expect(((await oversized.json()) as { error?: string }).error).toBe("File exceeds the maximum upload size.");
  });

  it("keeps failed uploads out of the gallery and allows a later retry", async () => {
    const missing = await bodyOf<{ assetId: string }>(await startUpload(ownerToken, "missing-photo.jpg", 1200, `missing-${stamp}`), 200);
    const missingComplete = await complete(ownerToken, missing.assetId);
    expect(missingComplete.status).toBe(400);
    expect(((await missingComplete.json()) as { error?: string }).error).toBe("The file has not been uploaded yet.");
    expect((await db().collection("events").doc(eventId).collection("assets").doc(missing.assetId).get()).data()?.status).toBe("uploading");

    const failed = await bodyOf<{ assetId: string }>(await startUpload(ownerToken, "fail-photo.jpg", 1200, `fail-${stamp}`), 200);
    const failedComplete = await complete(ownerToken, failed.assetId);
    expect(failedComplete.status).toBe(400);
    expect((await db().collection("events").doc(eventId).collection("assets").doc(failed.assetId).get()).data()?.status).toBe("failed");

    const retry = await bodyOf<{ assetId: string; status?: string }>(await startUpload(ownerToken, "fail-photo.jpg", 1200, `fail-${stamp}`), 200);
    expect(retry.assetId).toBe(failed.assetId);
    expect(retry.status).toBe("failed");
    const recovered = await bodyOf<{ assetId: string }>(await startUpload(ownerToken, "retry-photo.jpg", 1200, `retry-${stamp}`), 200);
    expect((await complete(ownerToken, recovered.assetId)).status).toBe(200);
    uploadedIds.push(recovered.assetId);

    const aborted = await bodyOf<{ assetId: string }>(await startUpload(ownerToken, "abort-photo.jpg", 1200, `abort-${stamp}`), 200);
    expect((await api(`/api/uploads/${aborted.assetId}/abort`, ownerToken, { method: "POST" })).status).toBe(200);
    expect((await complete(ownerToken, aborted.assetId)).status).toBe(409);

    const gallery = await bodyOf<{ media: { assetId: string }[] }>(await api(`/api/client/events/${eventId}`, clientToken), 200);
    const visible = gallery.media.map((item) => item.assetId);
    expect(visible).toContain(existingAssetId);
    expect(visible).toContain(recovered.assetId);
    expect(visible).not.toContain(missing.assetId);
    expect(visible).not.toContain(failed.assetId);
    expect(visible).not.toContain(aborted.assetId);
  });
});
