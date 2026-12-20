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
let eventId = "";
let otherEventId = "";
let finalId = "";
let originalId = "";
let approved = false;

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

async function uploadPhoto(token: string, galleryId: string, filename: string, key: string, replaceAssetId?: string) {
  const started = await bodyOf<{ assetId: string }>(
    await post("/api/uploads", token, {
      eventId: galleryId,
      idempotencyKey: key,
      filename,
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: "main",
      ...(replaceAssetId ? { replaceAssetId } : {}),
    }),
    200,
  );
  if (!replaceAssetId) {
    const completed = await api(`/api/uploads/${started.assetId}/complete`, token, { method: "POST" });
    expect(completed.status, await completed.clone().text()).toBe(200);
  }
  return started.assetId;
}

async function include(galleryId: string, assetId: string) {
  const response = await api(`/api/admin/events/${galleryId}/final-photographs/${assetId}`, ownerToken, { method: "POST" });
  expect(response.status, await response.clone().text()).toBe(200);
}

async function approveDownloads() {
  if (approved) return;
  expect((await api(`/api/client/events/${eventId}/download-request`, clientToken, { method: "POST" })).status).toBe(200);
  const decision = await post(`/api/admin/manage-clients/${clientId}/events/${eventId}`, ownerToken, {
    action: "download",
    decision: "approve",
  });
  expect(decision.status, await decision.clone().text()).toBe(200);
  approved = true;
}

function manifestIds(manifest: { assetId: string }[]) {
  return manifest.map((file) => file.assetId);
}

describe("final photograph downloads", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `dl-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Download Owner" });
    clientId = await createPortalUser({ email: `dl-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Download Client" });
    otherId = await createPortalUser({ email: `dl-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "Download Other" });
    ownerToken = await emulatorToken(ownerId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);
    const first = await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId }), 200);
    const second = await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId: otherId }), 200);
    eventId = first.event.id;
    otherEventId = second.event.id;
    finalId = await uploadPhoto(ownerToken, eventId, "final.jpg", `dl-final-${stamp}`);
    originalId = await uploadPhoto(ownerToken, eventId, "original.jpg", `dl-original-${stamp}`);
    await include(eventId, finalId);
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
      const jobs = await database.collection("downloadJobs").where("eventId", "==", galleryId).get();
      await Promise.all(jobs.docs.map((doc) => doc.ref.delete()));
    }
    const albums = await database.collection("albumProjects").where("eventId", "==", eventId).get();
    await Promise.all(albums.docs.map((doc) => doc.ref.delete()));
    await Promise.all([ownerId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("denies a client download before the owner approves permission", async () => {
    const single = await bodyOf<{ error: string }>(await api(`/api/media/${finalId}?download=1`, clientToken), 403);
    const bulk = await bodyOf<{ error: string }>(await post(`/api/client/events/${eventId}/downloads`, clientToken, {}), 403);
    expect(single.error).toBe("Download permission has not been approved for this gallery.");
    expect(bulk.error).toBe("Download permission has not been approved for this gallery.");
    const viewed = await bodyOf<{ url: string }>(await api(`/api/media/${originalId}`, clientToken), 200);
    expect(viewed.url).toContain("http://127.0.0.1:0/events/");
  });

  it("downloads only the eligible final photograph after owner approval", async () => {
    await approveDownloads();
    const gallery = await bodyOf<{ media: { assetId: string; downloadable: boolean }[] }>(
      await api(`/api/client/events/${eventId}`, clientToken),
      200,
    );
    expect(gallery.media.find((item) => item.assetId === finalId)?.downloadable).toBe(true);
    expect(gallery.media.find((item) => item.assetId === originalId)?.downloadable).toBe(false);
    const key = String((await db().collection("events").doc(eventId).collection("assets").doc(finalId).get()).data()?.key ?? "");
    const single = await bodyOf<{ url: string }>(await api(`/api/media/${finalId}?download=1`, clientToken), 200);
    expect(single.url).toBe(`http://127.0.0.1:0/${key}`);
    const original = await bodyOf<{ error: string }>(await api(`/api/media/${originalId}?download=1`, clientToken), 403);
    expect(original.error).toBe("This photograph is not approved for download.");
    const studio = await bodyOf<{ url: string }>(await api(`/api/media/${originalId}?download=1`, ownerToken), 200);
    expect(studio.url).toContain(originalId);

    await post(`/api/client/events/${eventId}/selection`, clientToken, { assetId: originalId, selected: true });
    const poisonId = crypto.randomUUID();
    await db().collection("downloadJobs").doc(poisonId).set({
      eventId,
      clientId,
      status: "ready",
      type: "gallery",
      manifest: [{ assetId: originalId, url: "http://127.0.0.1:0/events/secret.jpg", filename: "secret.jpg" }],
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    const jobsBefore = (await db().collection("downloadJobs").where("eventId", "==", eventId).get()).size;
    const bulk = await bodyOf<{ manifest: { assetId: string; url: string }[]; excluded: { assetId: string }[]; message: string | null }>(
      await post(`/api/client/events/${eventId}/downloads`, clientToken, {
        type: "gallery",
        assetIds: [originalId, originalId, finalId],
        manifest: [{ assetId: originalId, url: "http://127.0.0.1:0/events/secret.jpg" }],
      }),
      200,
    );
    expect(manifestIds(bulk.manifest)).toEqual([finalId]);
    expect(bulk.manifest.some((file) => file.url.includes("secret"))).toBe(false);
    expect(new Set(manifestIds(bulk.manifest)).size).toBe(bulk.manifest.length);
    const again = await bodyOf<{ manifest: { assetId: string }[] }>(
      await post(`/api/client/events/${eventId}/downloads`, clientToken, { type: "selected", assetIds: [originalId, finalId, finalId] }),
      200,
    );
    expect(manifestIds(again.manifest)).toEqual([finalId]);
    expect((await api(`/api/client/events/${eventId}/downloads`, clientToken)).status).toBe(405);
    const poison = (await db().collection("downloadJobs").doc(poisonId).get()).data() ?? {};
    expect((poison.manifest as { url: string }[])[0]?.url).toContain("secret");
    expect((await db().collection("downloadJobs").where("eventId", "==", eventId).get()).size).toBe(jobsBefore + 2);
  });

  it("rejects another client", async () => {
    await approveDownloads();
    expect((await api(`/api/media/${finalId}?download=1`, otherToken)).status).toBe(404);
    expect((await post(`/api/client/events/${eventId}/downloads`, otherToken, { assetIds: [finalId] })).status).toBe(404);
    expect((await api(`/api/client/events/${otherEventId}`, clientToken)).status).toBe(404);
  });

  it("returns no files for an empty final set, including after album delivery", async () => {
    const looseId = await uploadPhoto(ownerToken, otherEventId, "loose.jpg", `dl-loose-${stamp}`);
    await db().collection("albumProjects").doc(`album-${stamp}`).set({
      eventId: otherEventId,
      clientId: otherId,
      reviewStatus: "finally_approved",
      productionStatus: "delivered",
      title: "Delivered album",
    });
    const denied = await bodyOf<{ error: string }>(await api(`/api/media/${looseId}?download=1`, otherToken), 403);
    expect(denied.error).toBe("Download permission has not been approved for this gallery.");
    expect((await api(`/api/client/events/${otherEventId}/download-request`, otherToken, { method: "POST" })).status).toBe(200);
    expect(
      (
        await post(`/api/admin/manage-clients/${otherId}/events/${otherEventId}`, ownerToken, {
          action: "download",
          decision: "approve",
        })
      ).status,
    ).toBe(200);
    await db().collection("albumProjects").doc(`album-${stamp}`).update({ productionStatus: "delivered" });
    const bulk = await bodyOf<{ manifest: { assetId: string }[]; message: string }>(
      await post(`/api/client/events/${otherEventId}/downloads`, otherToken, { type: "gallery" }),
      200,
    );
    expect(bulk.manifest).toEqual([]);
    expect(bulk.message).toBe("There are no final photographs available for download.");
    expect((await db().collection("events").doc(otherEventId).collection("assets").doc(looseId).get()).exists).toBe(true);
    expect((await db().collection("albumProjects").doc(`album-${stamp}`).get()).data()?.productionStatus).toBe("delivered");
  });

  it("excludes a stale reference and a replaced photograph until it is included again", async () => {
    await approveDownloads();
    const staleId = await uploadPhoto(ownerToken, eventId, "stale.jpg", `dl-stale-${stamp}`);
    await include(eventId, staleId);
    await db().collection("events").doc(eventId).collection("assets").doc(staleId).update({ completedAt: Date.now() + 5_000 });
    const stale = await bodyOf<{ error: string }>(await api(`/api/media/${staleId}?download=1`, clientToken), 403);
    expect(stale.error).toBe("This photograph is not approved for download.");

    const replacedId = await uploadPhoto(ownerToken, eventId, "replaced.jpg", `dl-replaced-${stamp}`);
    await include(eventId, replacedId);
    await uploadPhoto(ownerToken, eventId, "replaced-new.jpg", `dl-replaced-new-${stamp}`, replacedId);
    expect((await api(`/api/uploads/${replacedId}/complete`, ownerToken, { method: "POST" })).status).toBe(200);
    const during = await bodyOf<{ manifest: { assetId: string }[]; excluded: { assetId: string; reason: string }[] }>(
      await post(`/api/client/events/${eventId}/downloads`, clientToken, {}),
      200,
    );
    expect(manifestIds(during.manifest)).not.toContain(replacedId);
    expect(manifestIds(during.manifest)).toContain(finalId);
    expect(during.excluded.some((item) => item.assetId === replacedId && item.reason === "stale")).toBe(true);
    await include(eventId, replacedId);
    const restored = await bodyOf<{ url: string }>(await api(`/api/media/${replacedId}?download=1`, clientToken), 200);
    expect(restored.url).toContain(replacedId);
  });

  it("excludes a missing stored file and fails closed when storage times out", async () => {
    await approveDownloads();
    const missingId = `missing-dl-${stamp}`;
    const now = Date.now();
    const missingKey = `dusk-r2-mock/missing/dl-${stamp}.jpg`;
    await db().collection("uploadAssets").doc(missingId).set({ eventId, uid: ownerId, createdAt: now });
    await db().collection("events").doc(eventId).collection("assets").doc(missingId).set({
      eventId,
      key: missingKey,
      status: "completed",
      contentType: "image/jpeg",
      size: 1200,
      completedAt: now,
      originalFilename: "missing.jpg",
      subGalleryId: "main",
      createdAt: now,
    });
    await db().collection("events").doc(eventId).collection("finalPhotographs").doc(missingId).set({
      assetId: missingId,
      storageKey: missingKey,
      completionTime: now,
      fileSize: 1200,
      fileType: "image/jpeg",
      state: "current",
      filename: "missing.jpg",
      includedAt: now,
      includedBy: ownerId,
    });
    const missing = await bodyOf<{ error: string }>(await api(`/api/media/${missingId}?download=1`, clientToken), 404);
    expect(missing.error).toBe("This photograph is not available for download.");
    const partial = await bodyOf<{ manifest: { assetId: string }[]; excluded: { assetId: string; reason: string }[] }>(
      await post(`/api/client/events/${eventId}/downloads`, clientToken, {}),
      200,
    );
    expect(manifestIds(partial.manifest)).toContain(finalId);
    expect(manifestIds(partial.manifest)).not.toContain(missingId);
    expect(manifestIds(partial.manifest)).not.toContain(originalId);
    expect(partial.excluded.some((item) => item.assetId === missingId && item.reason === "missing")).toBe(true);

    const timeoutId = `timeout-dl-${stamp}`;
    const timeoutKey = `dusk-r2-mock/timeout/dl-${stamp}.jpg`;
    await db().collection("events").doc(eventId).collection("assets").doc(timeoutId).set({
      eventId,
      key: timeoutKey,
      status: "completed",
      contentType: "image/jpeg",
      size: 1200,
      completedAt: now,
      originalFilename: "timeout.jpg",
      subGalleryId: "main",
      createdAt: now,
    });
    await db().collection("events").doc(eventId).collection("finalPhotographs").doc(timeoutId).set({
      assetId: timeoutId,
      storageKey: timeoutKey,
      completionTime: now,
      fileSize: 1200,
      fileType: "image/jpeg",
      state: "current",
      filename: "timeout.jpg",
      includedAt: now,
      includedBy: ownerId,
    });
    const jobsBefore = (await db().collection("downloadJobs").where("eventId", "==", eventId).get()).size;
    const timedOut = await bodyOf<{ error: string; manifest?: unknown }>(
      await post(`/api/client/events/${eventId}/downloads`, clientToken, { type: "gallery", assetIds: [originalId] }),
      503,
    );
    expect(timedOut.error).toBe("The photographs could not be verified. No download links were created.");
    expect(timedOut.manifest).toBeUndefined();
    expect((await db().collection("downloadJobs").where("eventId", "==", eventId).get()).size).toBe(jobsBefore);
    const singleTimeout = await bodyOf<{ error: string }>(await api(`/api/media/${finalId}?download=1`, clientToken), 503);
    expect(singleTimeout.error).toBe("The photographs could not be verified. No download links were created.");
    await db().collection("events").doc(eventId).collection("finalPhotographs").doc(timeoutId).delete();
  });

  it("blocks new links after permission is revoked without erasing an issued link", async () => {
    await db().collection("events").doc(eventId).collection("finalPhotographs").doc(`timeout-dl-${stamp}`).delete().catch(() => undefined);
    await approveDownloads();
    const issued = await bodyOf<{ id: string; manifest: { url: string }[] }>(
      await post(`/api/client/events/${eventId}/downloads`, clientToken, {}),
      200,
    );
    expect(issued.manifest.length).toBeGreaterThan(0);
    const issuedUrl = issued.manifest[0]?.url ?? "";
    await db().collection("events").doc(eventId).update({ downloadsEnabled: false, downloadPermissionStatus: "rejected" });
    const single = await bodyOf<{ error: string }>(await api(`/api/media/${finalId}?download=1`, clientToken), 403);
    const bulk = await bodyOf<{ error: string }>(await post(`/api/client/events/${eventId}/downloads`, clientToken, {}), 403);
    expect(single.error).toBe("Download permission has not been approved for this gallery.");
    expect(bulk.error).toBe("Download permission has not been approved for this gallery.");
    const stored = (await db().collection("downloadJobs").doc(issued.id).get()).data() ?? {};
    expect((stored.manifest as { url: string }[])[0]?.url).toBe(issuedUrl);
    expect(issuedUrl).toContain("http://127.0.0.1:0/");
  });
});
