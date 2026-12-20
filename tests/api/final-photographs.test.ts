import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const ownerEmail = `final-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `final-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `final-client-${stamp}@dusk-dawn-test.example`;
const otherEmail = `final-other-${stamp}@dusk-dawn-test.example`;

let ownerId = "";
let staffId = "";
let clientId = "";
let otherId = "";
let ownerToken = "";
let staffToken = "";
let clientToken = "";
let otherToken = "";
let eventId = "";
let otherEventId = "";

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

function finalRef(assetId: string, galleryId = eventId) {
  return db().collection("events").doc(galleryId).collection("finalPhotographs").doc(assetId);
}

function assetRef(assetId: string, galleryId = eventId) {
  return db().collection("events").doc(galleryId).collection("assets").doc(assetId);
}

async function uploadPhoto(token: string, galleryId: string, filename: string, key: string, replaceAssetId?: string) {
  const started = await bodyOf<{ assetId: string }>(
    await api("/api/uploads", token, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId: galleryId,
        idempotencyKey: key,
        filename,
        contentType: "image/jpeg",
        contentLength: 1200,
        subGalleryId: "main",
        ...(replaceAssetId ? { replaceAssetId } : {}),
      }),
    }),
    200,
  );
  return started.assetId;
}

async function completePhoto(token: string, assetId: string) {
  return api(`/api/uploads/${assetId}/complete`, token, { method: "POST" });
}

async function addPhoto(token: string, galleryId: string, filename: string, key: string) {
  const assetId = await uploadPhoto(token, galleryId, filename, key);
  const completed = await completePhoto(token, assetId);
  expect(completed.status, await completed.clone().text()).toBe(200);
  return assetId;
}

function include(token: string | null, galleryId: string, assetId: string) {
  return api(`/api/admin/events/${galleryId}/final-photographs/${assetId}`, token, { method: "POST" });
}

function remove(token: string | null, galleryId: string, assetId: string) {
  return api(`/api/admin/events/${galleryId}/final-photographs/${assetId}`, token, { method: "DELETE" });
}

describe("final photographs", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Final Owner" });
    staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Final Staff" });
    clientId = await createPortalUser({ email: clientEmail, role: "client", name: "Final Client" });
    otherId = await createPortalUser({ email: otherEmail, role: "client", name: "Final Other" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);
    const first = await bodyOf<{ event: { id: string } }>(
      await api("/api/admin/gallery-workflow", ownerToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId }),
      }),
      200,
    );
    const second = await bodyOf<{ event: { id: string } }>(
      await api("/api/admin/gallery-workflow", ownerToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId: otherId }),
      }),
      200,
    );
    eventId = first.event.id;
    otherEventId = second.event.id;
  });

  afterAll(async () => {
    const database = db();
    for (const galleryId of [eventId, otherEventId].filter(Boolean)) {
      for (const name of ["assets", "finalPhotographs", "selections", "favourites", "subGalleries", "members", "uploadIdempotency", "downloadHistory"]) {
        const refs = await database.collection("events").doc(galleryId).collection(name).listDocuments();
        await Promise.all(refs.map((ref) => ref.delete()));
      }
      await database.collection("events").doc(galleryId).delete().catch(() => undefined);
      const uploads = await database.collection("uploadAssets").where("eventId", "==", galleryId).get();
      await Promise.all(uploads.docs.map((doc) => doc.ref.delete()));
    }
    for (const id of [clientId, otherId]) {
      const logs = await database.collection("activityLogs").where("clientId", "==", id).get();
      await Promise.all(logs.docs.map((doc) => doc.ref.delete()));
    }
    await Promise.all([ownerId, staffId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("lets an owner include a photograph and remove it without deleting the file", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "owner-final.jpg", `owner-final-${stamp}`);
    const before = (await db().collection("events").doc(eventId).get()).data() ?? {};
    const included = await bodyOf<{ duplicate: boolean; photograph: { state: string; includedBy: string } }>(
      await include(ownerToken, eventId, assetId),
      200,
    );
    expect(included.duplicate).toBe(false);
    expect(included.photograph.state).toBe("current");
    expect(included.photograph.includedBy).toBe(ownerId);
    const asset = (await assetRef(assetId).get()).data() ?? {};
    const saved = (await finalRef(assetId).get()).data() ?? {};
    expect(saved).toMatchObject({
      assetId,
      storageKey: asset.key,
      completionTime: asset.completedAt,
      fileSize: asset.size,
      fileType: asset.contentType,
      state: "current",
    });
    const removed = await bodyOf<{ removed: boolean; galleryFileKept: boolean }>(await remove(ownerToken, eventId, assetId), 200);
    expect(removed).toEqual({ removed: true, galleryFileKept: true });
    expect((await finalRef(assetId).get()).exists).toBe(false);
    expect((await assetRef(assetId).get()).exists).toBe(true);
    const after = (await db().collection("events").doc(eventId).get()).data() ?? {};
    expect(after.downloadsEnabled ?? null).toBe(before.downloadsEnabled ?? null);
    expect(after.downloadPermissionStatus ?? null).toBe(before.downloadPermissionStatus ?? null);
  });

  it("lets staff include and remove a photograph", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "staff-final.jpg", `staff-final-${stamp}`);
    const included = await bodyOf<{ photograph: { includedBy: string; state: string } }>(await include(staffToken, eventId, assetId), 200);
    expect(included.photograph.includedBy).toBe(staffId);
    expect(included.photograph.state).toBe("current");
    expect((await remove(staffToken, eventId, assetId)).status).toBe(200);
    expect((await finalRef(assetId).get()).exists).toBe(false);
    expect((await assetRef(assetId).get()).exists).toBe(true);
  });

  it("rejects a client, including one adding their own photograph", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "client-blocked.jpg", `client-blocked-${stamp}`);
    const own = await bodyOf<{ error: string }>(await include(clientToken, eventId, assetId), 403);
    const other = await bodyOf<{ error: string }>(await include(otherToken, otherEventId, assetId), 403);
    const removed = await remove(clientToken, eventId, assetId);
    expect(own.error).toBe("Active staff access is required.");
    expect(other.error).toBe("Active staff access is required.");
    expect(removed.status).toBe(403);
    expect((await finalRef(assetId).get()).exists).toBe(false);
    expect((await finalRef(assetId, otherEventId).get()).exists).toBe(false);
  });

  it("rejects a signed-out caller", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "signed-out.jpg", `signed-out-${stamp}`);
    expect((await include(null, eventId, assetId)).status).toBe(401);
    expect((await api(`/api/admin/events/${eventId}/final-photographs`, null)).status).toBe(401);
    expect((await finalRef(assetId).get()).exists).toBe(false);
  });

  it("does not create a second reference when the same photograph is included again", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "duplicate.jpg", `duplicate-${stamp}`);
    await include(ownerToken, eventId, assetId);
    const first = (await finalRef(assetId).get()).data() ?? {};
    const again = await bodyOf<{ duplicate: boolean }>(await include(staffToken, eventId, assetId), 200);
    const second = (await finalRef(assetId).get()).data() ?? {};
    const listed = await bodyOf<{ count: number }>(await api(`/api/admin/events/${eventId}/final-photographs`, ownerToken), 200);
    expect(again.duplicate).toBe(true);
    expect(second.includedAt).toBe(first.includedAt);
    expect(second.includedBy).toBe(first.includedBy);
    expect(listed.count).toBeGreaterThan(0);
    const rows = await db().collection("events").doc(eventId).collection("finalPhotographs").where("assetId", "==", assetId).get();
    expect(rows.size).toBe(1);
  });

  it("rejects an invalid id, another client's photograph, an unfinished upload, and a missing file", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "cross.jpg", `cross-${stamp}`);
    const invalid = await bodyOf<{ error: string }>(await include(ownerToken, eventId, "not.valid"), 400);
    const crossed = await bodyOf<{ error: string }>(await include(ownerToken, otherEventId, assetId), 404);
    expect(invalid.error).toBe("A valid photograph is required.");
    expect(crossed.error).toBe("Photograph was not found.");
    expect((await finalRef(assetId, otherEventId).get()).exists).toBe(false);

    const pendingId = await uploadPhoto(ownerToken, eventId, "pending.jpg", `pending-${stamp}`);
    const pending = await bodyOf<{ error: string }>(await include(ownerToken, eventId, pendingId), 400);
    expect(pending.error).toBe("Only a completed photograph can be included.");
    expect((await finalRef(pendingId).get()).exists).toBe(false);

    const missingId = `missing-${stamp}`;
    await assetRef(missingId).set({
      eventId,
      key: `dusk-r2-mock/missing/final-${stamp}.jpg`,
      status: "completed",
      contentType: "image/jpeg",
      size: 1200,
      completedAt: Date.now(),
      originalFilename: "missing.jpg",
      subGalleryId: "main",
      createdAt: Date.now(),
    });
    const missing = await bodyOf<{ error: string }>(await include(ownerToken, eventId, missingId), 400);
    expect(missing.error).toBe("This photograph could not be found in storage.");
    expect((await finalRef(missingId).get()).exists).toBe(false);

    const timeoutId = `timeout-${stamp}`;
    await assetRef(timeoutId).set({
      eventId,
      key: `dusk-r2-mock/timeout/final-${stamp}.jpg`,
      status: "completed",
      contentType: "image/jpeg",
      size: 1200,
      completedAt: Date.now(),
      originalFilename: "timeout.jpg",
      subGalleryId: "main",
      createdAt: Date.now(),
    });
    const timeout = await bodyOf<{ error: string }>(await include(ownerToken, eventId, timeoutId), 503);
    expect(timeout.error).toBe("This photograph could not be verified. It was not added to the final photographs.");
    expect((await finalRef(timeoutId).get()).exists).toBe(false);
  });

  it("invalidates a final photograph when replacement starts and keeps it excluded if that replacement is aborted", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "replace-start.jpg", `replace-start-${stamp}`);
    await include(ownerToken, eventId, assetId);
    const approved = (await finalRef(assetId).get()).data() ?? {};
    await uploadPhoto(ownerToken, eventId, "replace-start-new.jpg", `replace-start-new-${stamp}`, assetId);
    const during = (await finalRef(assetId).get()).data() ?? {};
    expect(during.state).toBe("needs_review");
    expect(during.storageKey).toBe(approved.storageKey);
    expect(during.completionTime).toBe(approved.completionTime);
    expect(during.fileSize).toBe(approved.fileSize);
    expect(during.fileType).toBe(approved.fileType);
    const aborted = await api(`/api/uploads/${assetId}/abort`, ownerToken, { method: "POST" });
    expect(aborted.status).toBe(200);
    const after = await bodyOf<{ error: string }>(await include(ownerToken, eventId, assetId), 400);
    expect(after.error).toBe("Only a completed photograph can be included.");
    expect((await finalRef(assetId).get()).data()?.state).toBe("needs_review");
  });

  it("keeps a failed replacement out of the final set", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "replace-fail.jpg", `replace-fail-${stamp}`);
    await include(staffToken, eventId, assetId);
    const approvedAt = (await finalRef(assetId).get()).data()?.completionTime;
    await uploadPhoto(ownerToken, eventId, "fail-replace.jpg", `replace-fail-new-${stamp}`, assetId);
    const failed = await completePhoto(ownerToken, assetId);
    expect(failed.status).toBeGreaterThanOrEqual(400);
    const kept = (await finalRef(assetId).get()).data() ?? {};
    expect(kept.state).toBe("needs_review");
    expect(kept.completionTime).toBe(approvedAt);
    const again = await include(ownerToken, eventId, assetId);
    expect(again.status).toBe(400);
    expect((await finalRef(assetId).get()).data()?.state).toBe("needs_review");
  });

  it("requires the replacement to be included again after it succeeds", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "replace-ok.jpg", `replace-ok-${stamp}`);
    await include(ownerToken, eventId, assetId);
    const previous = (await finalRef(assetId).get()).data()?.completionTime;
    await uploadPhoto(ownerToken, eventId, "replace-ok-new.jpg", `replace-ok-new-${stamp}`, assetId);
    expect((await completePhoto(ownerToken, assetId)).status).toBe(200);
    const waiting = (await finalRef(assetId).get()).data() ?? {};
    const replaced = (await assetRef(assetId).get()).data() ?? {};
    expect(waiting.state).toBe("needs_review");
    expect(waiting.completionTime).toBe(previous);
    expect(replaced.completedAt).not.toBe(previous);
    expect(replaced.status).toBe("completed");
    const restored = await bodyOf<{ duplicate: boolean; photograph: { state: string } }>(await include(staffToken, eventId, assetId), 200);
    const current = (await finalRef(assetId).get()).data() ?? {};
    expect(restored.duplicate).toBe(false);
    expect(restored.photograph.state).toBe("current");
    expect(current.completionTime).toBe(replaced.completedAt);
    expect(current.storageKey).toBe(replaced.key);
    expect(current.state).toBe("current");
  });

  it("removes the reference only after the gallery photo is deleted", async () => {
    const gone = await addPhoto(ownerToken, eventId, "delete-final.jpg", `delete-final-${stamp}`);
    const kept = await addPhoto(ownerToken, eventId, "delete-kept.jpg", `delete-kept-${stamp}`);
    await include(ownerToken, eventId, gone);
    await include(ownerToken, eventId, kept);
    const blocked = await bodyOf<{ error: string }>(
      await api(`/api/admin/events/${eventId}/media/${gone}`, ownerToken, { method: "DELETE" }),
      409,
    );
    expect(blocked.error).toContain("final photographs");
    expect(blocked.error).toContain("Confirm forced delete.");
    expect((await finalRef(gone).get()).exists).toBe(true);
    expect((await assetRef(gone).get()).exists).toBe(true);
    const deleted = await api(`/api/admin/events/${eventId}/media/${gone}?force=1`, ownerToken, { method: "DELETE" });
    expect(deleted.status).toBe(200);
    expect((await finalRef(gone).get()).exists).toBe(false);
    expect((await assetRef(gone).get()).exists).toBe(false);
    expect((await finalRef(kept).get()).exists).toBe(true);
    expect((await assetRef(kept).get()).exists).toBe(true);
  });

  it("keeps the reference when storage deletion fails", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "storage-fail.jpg", `storage-fail-${stamp}`);
    const otherId = await addPhoto(ownerToken, eventId, "storage-other.jpg", `storage-other-${stamp}`);
    await include(ownerToken, eventId, assetId);
    await include(ownerToken, eventId, otherId);
    const approved = (await finalRef(assetId).get()).data() ?? {};
    await assetRef(assetId).update({ key: `dusk-r2-mock/timeout/final-delete-${stamp}.jpg` });
    const response = await bodyOf<{ error: string }>(
      await api(`/api/admin/events/${eventId}/media/${assetId}?force=1`, ownerToken, { method: "DELETE" }),
      503,
    );
    expect(response.error).toBe("The photo file could not be removed. The gallery record was kept.");
    expect((await assetRef(assetId).get()).exists).toBe(true);
    expect((await finalRef(assetId).get()).data()).toMatchObject({
      state: approved.state,
      storageKey: approved.storageKey,
      completionTime: approved.completionTime,
    });
    expect((await finalRef(otherId).get()).exists).toBe(true);
  });

  it("keeps the reference when a photograph moves between folders", async () => {
    const moved = await addPhoto(ownerToken, eventId, "moved.jpg", `moved-${stamp}`);
    const stayed = await addPhoto(ownerToken, eventId, "stayed.jpg", `stayed-${stamp}`);
    await include(staffToken, eventId, moved);
    await include(ownerToken, eventId, stayed);
    const before = (await finalRef(moved).get()).data();
    const folder = await bodyOf<{ id: string }>(
      await api(`/api/admin/events/${eventId}/sub-galleries`, ownerToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: `Ceremony ${stamp}` }),
      }),
      200,
    );
    const response = await api(`/api/admin/events/${eventId}/media/${moved}`, ownerToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subGalleryId: folder.id }),
    });
    expect(response.status).toBe(200);
    expect((await assetRef(moved).get()).data()?.subGalleryId).toBe(folder.id);
    expect((await finalRef(moved).get()).data()).toEqual(before);
    expect((await finalRef(stayed).get()).exists).toBe(true);
    expect((await assetRef(stayed).get()).data()?.subGalleryId).not.toBe(folder.id);
  });

  it("leaves gallery selection, album listing, and download permission alone", async () => {
    const assetId = await addPhoto(ownerToken, eventId, "workflow.jpg", `workflow-${stamp}`);
    const selected = await api(`/api/client/events/${eventId}/selection`, clientToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assetId, selected: true }),
    });
    expect(selected.status).toBe(200);
    expect((await finalRef(assetId).get()).exists).toBe(false);
    await include(ownerToken, eventId, assetId);
    const eventBefore = (await db().collection("events").doc(eventId).get()).data() ?? {};
    const albums = await api("/api/admin/albums", ownerToken);
    expect(albums.status).toBe(200);
    const requested = await api(`/api/client/events/${eventId}/download-request`, clientToken, { method: "POST" });
    expect(requested.status).toBe(200);
    const staffDecision = await bodyOf<{ error: string }>(
      await api(`/api/admin/manage-clients/${clientId}/events/${eventId}`, staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "download", decision: "approve" }),
      }),
      403,
    );
    expect(staffDecision.error).toBe("Owner access is required.");
    const eventAfter = (await db().collection("events").doc(eventId).get()).data() ?? {};
    expect(eventAfter.downloadPermissionStatus).toBe("pending");
    expect(eventAfter.downloadsEnabled).toBe(false);
    expect((await finalRef(assetId).get()).data()?.state).toBe("current");
    expect((await db().collection("events").doc(eventId).collection("selections").doc(assetId).get()).exists).toBe(true);
    const download = await api(`/api/media/${assetId}?download=1`, clientToken);
    expect(download.status).toBe(403);
    expect(eventBefore.clientId).toBe(clientId);
  });
});
