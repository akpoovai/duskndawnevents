import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import {
  api,
  assertIsolatedTarget,
  cleanupEnquiry,
  createPortalUser,
  deletePortalUser,
  emulatorToken,
  enquiryCount,
} from "../support/isolated";

const stamp = `${Date.now()}`;
const password = "test-only-password";
const ownerEmail = `workflow-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `workflow-staff-${stamp}@dusk-dawn-test.example`;
const logoutEmail = `workflow-logout-${stamp}@dusk-dawn-test.example`;
const emptyEmail = `workflow-empty-${stamp}@dusk-dawn-test.example`;
const clientEmail = `workflow-client-${stamp}@dusk-dawn-test.example`;
const otherEmail = `workflow-other-${stamp}@dusk-dawn-test.example`;
const inactiveEmail = `workflow-inactive-${stamp}@dusk-dawn-test.example`;
const enquiryEmail = `workflow-enquiry-${stamp}@dusk-dawn-test.example`;
const recordId = `workflow-record-${stamp}`;

const userIds: string[] = [];
const eventIds: string[] = [];
const albumIds: string[] = [];
const packageIds: string[] = [];

let ownerId = "";
let staffId = "";
let ownerToken = "";
let staffToken = "";
let clientId = "";
let clientPassword = "";
let clientToken = "";
let otherClientId = "";
let otherEventId = "";
let otherToken = "";
let emptyClientId = "";
let galleryEventId = "";
let ceremonyEventId = "";
let photoA = "";
let photoB = "";
let photoC = "";
let albumId = "";
let packageId = "";
let enquiryId = "";

function db() {
  return getFirestore(createAdminApp());
}

async function bodyOf<T>(response: Response, status: number): Promise<T> {
  if (response.status !== status) {
    const text = await response.text();
    expect(response.status, text.slice(0, 300)).toBe(status);
  }
  return response.json() as Promise<T>;
}

async function passwordSignIn(email: string, secret: string) {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test-only-api-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: secret, returnSecureToken: true }),
    },
  );
  const payload = (await response.json()) as { idToken?: string; refreshToken?: string };
  return {
    ok: response.ok,
    idToken: payload.idToken ?? "",
    refreshToken: payload.refreshToken ?? "",
  };
}

async function refreshIdToken(refreshToken: string) {
  const response = await fetch("http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=test-only-api-key", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  const payload = (await response.json()) as { id_token?: string };
  return { ok: response.ok, idToken: payload.id_token ?? "" };
}

function eventBody(targetClientId: string, name: string) {
  return {
    clientId: targetClientId,
    name,
    type: "Wedding",
    date: "2026-12-20",
    status: "confirmed",
    venue: "First Hall",
    location: "First Hall",
    selectionLimit: 10,
    selectionEnabled: true,
    downloadsEnabled: false,
    totalAmount: 0,
    advancePayment: 0,
  };
}

async function startUpload(token: string, eventId: string, key: string, filename: string) {
  const response = await api("/api/uploads", token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: key,
      filename,
      contentType: "image/jpeg",
      contentLength: 1200,
      subGalleryId: "main",
    }),
  });
  const payload = (await response.json()) as { assetId?: string; url?: string; error?: string };
  return { httpStatus: response.status, assetId: payload.assetId ?? "", url: payload.url ?? "", error: payload.error ?? "" };
}

async function finishUpload(token: string, assetId: string) {
  const response = await api(`/api/uploads/${assetId}/complete`, token, { method: "POST" });
  const payload = (await response.json()) as { status?: string; error?: string; assetId?: string };
  return { status: response.status, payload };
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

beforeAll(async () => {
  assertIsolatedTarget();
  if (new URL("http://127.0.0.1:3100").port === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Workflow Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Workflow Staff" });
  const logoutId = await createPortalUser({ email: logoutEmail, role: "staff", name: "Workflow Logout" });
  emptyClientId = await createPortalUser({ email: emptyEmail, role: "client", name: "Workflow Empty" });
  userIds.push(ownerId, staffId, logoutId, emptyClientId);
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  await db().collection("clientRecords").doc(recordId).set({
    clientName: `Workflow Record ${stamp}`,
    brideName: "Bride",
    groomName: "Groom",
    email: `record-${stamp}@dusk-dawn-test.example`,
    phone: "9344131116",
    weddingDate: "2026-12-20",
    status: "completed",
    formerClientId: `former-${stamp}`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
});

afterAll(async () => {
  await Promise.all(eventIds.map((eventId) => deleteEventTree(eventId)));
  await Promise.all(
    albumIds.map(async (id) => {
      const ref = db().collection("albumProjects").doc(id);
      const pages = await ref.collection("pages").get();
      await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
      await ref.delete().catch(() => undefined);
    }),
  );
  await Promise.all(packageIds.map((id) => db().collection("packages").doc(id).delete().catch(() => undefined)));
  await db().collection("clientRecords").doc(recordId).delete().catch(() => undefined);
  await cleanupEnquiry(enquiryEmail);
  for (const id of userIds) {
    const docs = await db().collection("clients").doc(id).collection("documents").get();
    await Promise.all(docs.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all(userIds.map((id) => deletePortalUser(id)));
});

describe("portal authentication", () => {
  it("rejects a signed-out request, a wrong password, and an inactive account", async () => {
    expect((await api("/api/session", null)).status).toBe(401);
    expect((await api("/api/admin/clients", null)).status).toBe(401);
    expect((await api("/api/client/home", null)).status).toBe(401);

    const wrong = await passwordSignIn(ownerEmail, "wrong-password");
    expect(wrong.ok).toBe(false);
    expect(wrong.idToken).toBe("");

    const created = await api("/api/admin/clients", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Inactive Client", email: inactiveEmail, phone: "9344131116" }),
    });
    const createdBody = await bodyOf<{ client: { id: string }; temporaryPassword: string }>(created, 200);
    userIds.push(createdBody.client.id);
    const before = await passwordSignIn(inactiveEmail, createdBody.temporaryPassword);
    expect(before.ok).toBe(true);
    const session = await api("/api/session", before.idToken);
    expect(session.status).toBe(200);

    const disabled = await api(`/api/admin/clients/${createdBody.client.id}`, ownerToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "inactive" }),
    });
    expect(disabled.status).toBe(200);
    const expired = await api("/api/session", before.idToken);
    const expiredBody = await bodyOf<{ error?: string }>(expired, 403);
    expect(expiredBody.error).toBe("This account is inactive.");
    const again = await passwordSignIn(inactiveEmail, createdBody.temporaryPassword);
    expect(again.ok).toBe(false);
    expect((await api("/api/client/home", before.idToken)).status).toBe(403);
  });

  it("keeps a session across refresh and revokes it on logout", async () => {
    const first = await passwordSignIn(logoutEmail, password);
    expect(first.ok).toBe(true);
    expect(first.idToken.length).toBeGreaterThan(20);
    expect(first.refreshToken.length).toBeGreaterThan(20);
    const again = await api("/api/session", first.idToken);
    expect(again.status).toBe(200);
    const refreshed = await refreshIdToken(first.refreshToken);
    expect(refreshed.ok).toBe(true);
    expect(refreshed.idToken.length).toBeGreaterThan(20);
    expect((await api("/api/session", refreshed.idToken)).status).toBe(200);

    const logout = await api("/api/session/logout", first.idToken, { method: "POST" });
    expect(await bodyOf(logout, 200)).toEqual({ revoked: true });
    expect((await api("/api/session", first.idToken)).status).toBe(401);
    expect((await api("/api/admin/clients", refreshed.idToken)).status).toBe(401);
    const replacement = await passwordSignIn(logoutEmail, password);
    expect(replacement.ok).toBe(true);
    expect((await api("/api/session", replacement.idToken)).status).toBe(200);
  });
});

describe("admin and client workflows", () => {
  it("creates, views, and edits a client without changing another client", async () => {
    const created = await api("/api/admin/clients", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Workflow Client",
        email: clientEmail,
        phone: "9344131116",
        brideName: "Asha",
        groomName: "Dev",
      }),
    });
    const createdBody = await bodyOf<{ client: { id: string; email: string }; temporaryPassword: string }>(created, 200);
    clientId = createdBody.client.id;
    clientPassword = createdBody.temporaryPassword;
    userIds.push(clientId);
    expect(clientPassword.length).toBeGreaterThan(8);

    const duplicate = await api("/api/admin/clients", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Workflow Client", email: clientEmail, phone: "9344131116" }),
    });
    expect(duplicate.status).toBe(409);

    const other = await api("/api/admin/gallery-workflow", ownerToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Other Client", email: otherEmail, phone: "9000000000" }),
    });
    const otherBody = await bodyOf<{ client: { id: string; phone: string }; event: { id: string }; temporaryPassword: string }>(other, 200);
    otherClientId = otherBody.client.id;
    otherEventId = otherBody.event.id;
    userIds.push(otherClientId);
    eventIds.push(otherEventId);
    const otherSignIn = await passwordSignIn(otherEmail, otherBody.temporaryPassword);
    expect(otherSignIn.ok).toBe(true);
    otherToken = otherSignIn.idToken;

    const edited = await api(`/api/admin/clients/${clientId}`, staffToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: "9344131117", address: "Test Lane" }),
    });
    expect(edited.status).toBe(200);
    const viewed = await bodyOf<{ client: { phone: string; address: string; email: string }; events: unknown[] }>(
      await api(`/api/admin/clients/${clientId}`, ownerToken),
      200,
    );
    expect(viewed.client.phone).toBe("9344131117");
    expect(viewed.client.address).toBe("Test Lane");
    expect(viewed.client.email).toBe(clientEmail);
    const untouched = await bodyOf<{ client: { phone: string } }>(await api(`/api/admin/clients/${otherClientId}`, ownerToken), 200);
    expect(untouched.client.phone).toBe("9000000000");
    expect((await api(`/api/admin/clients/${clientId}`, otherToken)).status).toBe(403);
  });

  it("assigns one gallery, edits the event, and rejects a duplicate event", async () => {
    const assigned = await api("/api/admin/gallery-workflow", ownerToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId }),
    });
    const assignedBody = await bodyOf<{ event: { id: string; clientId: string }; created: boolean }>(assigned, 200);
    galleryEventId = assignedBody.event.id;
    eventIds.push(galleryEventId);
    expect(assignedBody.created).toBe(true);
    expect(assignedBody.event.clientId).toBe(clientId);

    const repeat = await bodyOf<{ event: { id: string }; created: boolean }>(
      await api("/api/admin/gallery-workflow", staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId }),
      }),
      200,
    );
    expect(repeat.created).toBe(false);
    expect(repeat.event.id).toBe(galleryEventId);

    const edited = await bodyOf<{ location: string; venue: string }>(
      await api(`/api/admin/events/${galleryEventId}`, ownerToken, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ location: "Chapel Garden", venue: "Chapel Garden" }),
      }),
      200,
    );
    expect(edited.location).toBe("Chapel Garden");
    expect(edited.venue).toBe("Chapel Garden");

    const ceremony = await bodyOf<{ id: string }>(
      await api("/api/admin/events", staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(eventBody(clientId, `Ceremony ${stamp}`)),
      }),
      200,
    );
    ceremonyEventId = ceremony.id;
    eventIds.push(ceremonyEventId);
    const duplicate = await api("/api/admin/events", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(eventBody(clientId, `Ceremony ${stamp}`)),
    });
    const duplicateBody = await bodyOf<{ error?: string }>(duplicate, 409);
    expect(duplicateBody.error).toBe("This client already has an event with that name on this date.");
    expect((await db().collection("events").doc(otherEventId).get()).data()?.name).toBe("Other Client");
  });

  it("uploads several photos and does not report a failed or missing upload as success", async () => {
    const signIn = await passwordSignIn(clientEmail, clientPassword);
    expect(signIn.ok).toBe(true);
    clientToken = signIn.idToken;

    const first = await startUpload(ownerToken, galleryEventId, `photo-a-${stamp}`, "photo-a.jpg");
    expect(first.httpStatus).toBe(200);
    expect(first.url).toContain(`http://127.0.0.1:3100/api/test-r2-upload/events/${galleryEventId}/originals/`);
    photoA = first.assetId;
    const firstDone = await finishUpload(ownerToken, photoA);
    expect(firstDone.status).toBe(200);
    expect(firstDone.payload.status).toBe("completed");

    const same = await startUpload(ownerToken, galleryEventId, `photo-a-${stamp}`, "photo-a.jpg");
    expect(same.assetId).toBe(photoA);
    const sameDone = await finishUpload(ownerToken, photoA);
    expect(sameDone.status).toBe(200);
    expect((await db().collection("events").doc(galleryEventId).get()).data()?.mediaCount).toBe(1);

    const failed = await startUpload(ownerToken, galleryEventId, `photo-fail-${stamp}`, "fail-photo.jpg");
    expect(failed.httpStatus).toBe(200);
    const failedDone = await finishUpload(ownerToken, failed.assetId);
    expect(failedDone.status).toBe(400);
    expect(failedDone.payload.error).toBe("Uploaded file does not match the authorized upload.");
    expect((await db().collection("events").doc(galleryEventId).collection("assets").doc(failed.assetId).get()).data()?.status).toBe("failed");

    const missing = await startUpload(ownerToken, galleryEventId, `photo-missing-${stamp}`, "missing-photo.jpg");
    expect(missing.httpStatus).toBe(200);
    const missingDone = await finishUpload(ownerToken, missing.assetId);
    expect(missingDone.status).toBe(400);
    expect(missingDone.payload.error).toBe("The file has not been uploaded yet.");
    expect((await db().collection("events").doc(galleryEventId).collection("assets").doc(missing.assetId).get()).data()?.status).not.toBe("completed");

    const second = await startUpload(ownerToken, galleryEventId, `photo-b-${stamp}`, "photo-b.jpg");
    photoB = second.assetId;
    expect((await finishUpload(ownerToken, photoB)).status).toBe(200);
    expect((await db().collection("events").doc(galleryEventId).get()).data()?.mediaCount).toBe(2);

    const orphanId = `orphan${stamp}`;
    await db().collection("events").doc(galleryEventId).collection("assets").doc(orphanId).set({
      status: "completed",
      key: `events/${galleryEventId}/originals/${orphanId}.jpg`,
      contentType: "image/jpeg",
      originalFilename: "gone.jpg",
      subGalleryId: "main",
      size: 1200,
    });
    await db().collection("uploadAssets").doc(orphanId).set({ eventId: galleryEventId });
    const missingMedia = await bodyOf<{ error?: string }>(await api(`/api/media/${orphanId}`, clientToken), 404);
    expect(missingMedia.error).toBe("Media was not found.");
    await db().collection("events").doc(galleryEventId).collection("assets").doc(orphanId).delete();
    await db().collection("uploadAssets").doc(orphanId).delete();
  });

  it("separates owner and staff permissions", async () => {
    const blockedUpload = await api("/api/uploads", staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId: galleryEventId,
        idempotencyKey: `staff-blocked-${stamp}`,
        filename: "blocked.jpg",
        contentType: "image/jpeg",
        contentLength: 1200,
        subGalleryId: "main",
      }),
    });
    const blockedBody = await bodyOf<{ error?: string }>(blockedUpload, 403);
    expect(blockedBody.error).toBe("Event upload access is required.");
    const blockedAssets = await db().collection("events").doc(galleryEventId).collection("assets").where("idempotencyKey", "==", `staff-blocked-${stamp}`).get();
    expect(blockedAssets.empty).toBe(true);

    const creatorUpload = await startUpload(staffToken, ceremonyEventId, `ceremony-${stamp}`, "ceremony.jpg");
    expect(creatorUpload.httpStatus).toBe(200);
    expect((await db().collection("events").doc(ceremonyEventId).collection("members").doc(staffId).get()).exists).toBe(true);

    const staffDelete = await api(`/api/admin/events/${galleryEventId}/media/${photoA}`, staffToken, { method: "DELETE" });
    expect((await bodyOf<{ error?: string }>(staffDelete, 403)).error).toBe("Owner access is required.");
    expect((await db().collection("events").doc(galleryEventId).collection("assets").doc(photoA).get()).exists).toBe(true);

    const staffAssign = await api(`/api/admin/events/${galleryEventId}/members/${staffId}`, staffToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect(staffAssign.status).toBe(403);
    const clientAssign = await api(`/api/admin/events/${galleryEventId}/members/${clientId}`, ownerToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "editor" }),
    });
    expect((await bodyOf<{ error?: string }>(clientAssign, 400)).error).toBe("Choose an active staff account.");

    const assigned = await bodyOf<{ role: string }>(
      await api(`/api/admin/events/${galleryEventId}/members/${staffId}`, ownerToken, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role: "editor" }),
      }),
      200,
    );
    expect(assigned.role).toBe("editor");
    const staffPhoto = await startUpload(staffToken, galleryEventId, `photo-c-${stamp}`, "photo-c.jpg");
    expect(staffPhoto.httpStatus).toBe(200);
    photoC = staffPhoto.assetId;
    expect((await finishUpload(staffToken, photoC)).status).toBe(200);

    const removed = await api(`/api/admin/events/${galleryEventId}/media/${photoB}`, ownerToken, { method: "DELETE" });
    expect((await bodyOf<{ deleted?: boolean }>(removed, 200)).deleted).toBe(true);
    expect((await db().collection("events").doc(galleryEventId).collection("assets").doc(photoB).get()).exists).toBe(false);
    expect((await db().collection("events").doc(galleryEventId).collection("assets").doc(photoA).get()).exists).toBe(true);
    expect((await db().collection("events").doc(galleryEventId).get()).data()?.mediaCount).toBe(2);
  });

  it("lets the owning client use the gallery and blocks the other client", async () => {
    const emptyHome = await bodyOf<{ galleries: unknown[] }>(await api("/api/client/home", await emulatorToken(emptyClientId)), 200);
    expect(emptyHome.galleries).toEqual([]);

    const home = await bodyOf<{ galleries: { id: string; name: string; location: string }[] }>(await api("/api/client/home", clientToken), 200);
    expect(home.galleries.map((gallery) => gallery.id)).toEqual(expect.arrayContaining([galleryEventId, ceremonyEventId]));
    expect(home.galleries.find((gallery) => gallery.id === galleryEventId)?.location).toBe("Chapel Garden");
    expect(home.galleries.some((gallery) => gallery.id === otherEventId)).toBe(false);

    const otherHome = await bodyOf<{ galleries: { id: string }[] }>(await api("/api/client/home", otherToken), 200);
    expect(otherHome.galleries.map((gallery) => gallery.id)).toEqual([otherEventId]);

    expect((await api(`/api/client/events/${galleryEventId}`, otherToken)).status).toBe(404);
    expect((await api(`/api/media/${photoA}`, otherToken)).status).toBe(404);

    const gallery = await bodyOf<{ media: { assetId: string }[]; event: { location: string } }>(
      await api(`/api/client/events/${galleryEventId}`, clientToken),
      200,
    );
    expect(gallery.event.location).toBe("Chapel Garden");
    expect(gallery.media.map((item) => item.assetId).sort()).toEqual([photoA, photoC].sort());

    const viewed = await bodyOf<{ url: string }>(await api(`/api/media/${photoA}`, clientToken), 200);
    expect(viewed.url).toContain("http://127.0.0.1:0/events/");
    const earlyDownload = await api(`/api/media/${photoA}?download=1`, clientToken);
    expect((await bodyOf<{ error?: string }>(earlyDownload, 403)).error).toBe("Download permission has not been approved for this gallery.");

    const favouriteOn = await bodyOf<{ favourite: boolean; favouriteCount: number }>(
      await api(`/api/client/events/${galleryEventId}/favourite`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: photoA, favourite: true }),
      }),
      200,
    );
    expect(favouriteOn.favourite).toBe(true);
    const favouriteOff = await bodyOf<{ favourite: boolean }>(
      await api(`/api/client/events/${galleryEventId}/favourite`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: photoA, favourite: false }),
      }),
      200,
    );
    expect(favouriteOff.favourite).toBe(false);
    const favouriteAgain = await bodyOf<{ favourite: boolean }>(
      await api(`/api/client/events/${galleryEventId}/favourite`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: photoA, favourite: true }),
      }),
      200,
    );
    expect(favouriteAgain.favourite).toBe(true);

    const selected = await bodyOf<{ selected: boolean; selectedCount: number }>(
      await api(`/api/client/events/${galleryEventId}/selection`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: photoA, selected: true }),
      }),
      200,
    );
    expect(selected.selected).toBe(true);
    expect(selected.selectedCount).toBe(1);
    const cleared = await bodyOf<{ selected: boolean; selectedCount: number }>(
      await api(`/api/client/events/${galleryEventId}/selection`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: photoA, selected: false }),
      }),
      200,
    );
    expect(cleared.selected).toBe(false);
    expect(cleared.selectedCount).toBe(0);
    const selectedAgain = await bodyOf<{ selectedCount: number }>(
      await api(`/api/client/events/${galleryEventId}/selection`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: photoA, selected: true }),
      }),
      200,
    );
    expect(selectedAgain.selectedCount).toBe(1);

    const adminView = await bodyOf<{ selections: string[]; favourites: string[]; event: { selectionCount: number } }>(
      await api(`/api/admin/events/${galleryEventId}`, staffToken),
      200,
    );
    expect(adminView.selections).toContain(photoA);
    expect(adminView.favourites).toContain(photoA);
    expect(adminView.event.selectionCount).toBe(1);
    expect((await db().collection("events").doc(otherEventId).get()).data()?.selectionCount ?? 0).toBe(0);

    const requested = await bodyOf<{ downloadPermissionStatus: string }>(
      await api(`/api/client/events/${galleryEventId}/download-request`, clientToken, { method: "POST" }),
      200,
    );
    expect(requested.downloadPermissionStatus).toBe("pending");
    const approved = await bodyOf<{ stats: { downloadPermissionStatus: string } }>(
      await api(`/api/admin/manage-clients/${clientId}/events/${galleryEventId}`, ownerToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "download", decision: "approve" }),
      }),
      200,
    );
    expect(approved.stats.downloadPermissionStatus).toBe("approved");
    const beforeFinal = await api(`/api/media/${photoA}?download=1`, clientToken);
    expect((await bodyOf<{ error: string }>(beforeFinal, 403)).error).toBe("This photograph is not approved for download.");
    expect(
      (
        await api(`/api/admin/events/${galleryEventId}/final-photographs/${photoA}`, ownerToken, { method: "POST" })
      ).status,
    ).toBe(200);
    const downloaded = await bodyOf<{ url: string }>(await api(`/api/media/${photoA}?download=1`, clientToken), 200);
    expect(downloaded.url).toContain("http://127.0.0.1:0/events/");
    expect((await api(`/api/media/${photoC}?download=1`, clientToken)).status).toBe(403);

    const completed = await bodyOf<{ selectionsLocked: boolean }>(
      await api(`/api/client/events/${galleryEventId}/selection`, clientToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "complete", confirmText: "COMPLETE SELECTION" }),
      }),
      200,
    );
    expect(completed.selectionsLocked).toBe(true);
    const locked = await api(`/api/client/events/${galleryEventId}/selection`, clientToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assetId: photoC, selected: true }),
    });
    expect(locked.status).toBe(403);
    expect((await db().collection("events").doc(galleryEventId).collection("selections").doc(photoC).get()).exists).toBe(false);
  });

  it("stores a document and rejects a missing document without creating a record", async () => {
    const presigned = await bodyOf<{ documentId: string; key: string; uploadUrl: string }>(
      await api(`/api/admin/clients/${clientId}/documents`, staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Wedding agreement",
          type: "agreement",
          contentType: "application/pdf",
          size: 1200,
          eventId: galleryEventId,
        }),
      }),
      200,
    );
    expect(presigned.uploadUrl).toContain("http://127.0.0.1:0/clients/");
    const saved = await api(`/api/admin/clients/${clientId}/documents`, staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        documentId: presigned.documentId,
        key: presigned.key,
        name: "Wedding agreement",
        type: "agreement",
        eventId: galleryEventId,
        visibleToClient: true,
        notes: "",
      }),
    });
    expect(saved.status).toBe(200);

    const missing = await api(`/api/admin/clients/${clientId}/documents`, staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        documentId: `missingdoc${stamp}`,
        key: `clients/${clientId}/documents/missingdoc${stamp}.pdf`,
        name: "Missing agreement",
        type: "agreement",
        visibleToClient: true,
        notes: "",
      }),
    });
    expect((await bodyOf<{ error?: string }>(missing, 400)).error).toBe("The file has not been uploaded yet.");

    const listed = await bodyOf<{ id: string; name: string }[]>(await api("/api/client/documents", clientToken), 200);
    expect(listed.map((document) => document.id)).toEqual([presigned.documentId]);
    const download = await bodyOf<{ url: string }>(await api(`/api/client/documents?download=${presigned.documentId}`, clientToken), 200);
    expect(download.url).toContain("http://127.0.0.1:0/clients/");
    expect((await api(`/api/client/documents?download=${presigned.documentId}`, otherToken)).status).toBe(404);
    expect((await db().collection("clients").doc(clientId).collection("documents").doc(`missingdoc${stamp}`).get()).exists).toBe(false);
  });

  it("creates an album, sends it for review, and hides it from the other client", async () => {
    const created = await bodyOf<{ id: string; title: string; visibleToClient: boolean }>(
      await api("/api/admin/albums", staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, eventId: galleryEventId, title: `Album ${stamp}` }),
      }),
      200,
    );
    albumId = created.id;
    albumIds.push(albumId);
    expect(created.visibleToClient).toBe(false);
    const renamed = await bodyOf<{ title: string }>(
      await api(`/api/admin/albums/${albumId}`, staffToken, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: `Album revised ${stamp}` }),
      }),
      200,
    );
    expect(renamed.title).toBe(`Album revised ${stamp}`);
    expect((await api(`/api/client/albums/${albumId}`, clientToken)).status).toBe(403);

    const presigned = await bodyOf<{ pageId: string; key: string; revision: number; uploadUrl: string }>(
      await api(`/api/admin/albums/${albumId}/pages`, staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filename: "page.jpg", contentType: "image/jpeg", size: 1200 }),
      }),
      200,
    );
    expect(presigned.uploadUrl).toContain("http://127.0.0.1:0/album-projects/");
    const page = await api(`/api/admin/albums/${albumId}/pages`, staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        pageId: presigned.pageId,
        key: presigned.key,
        filename: "page.jpg",
        contentType: "image/jpeg",
        revision: presigned.revision,
      }),
    });
    expect(page.status).toBe(200);
    const missingPage = await api(`/api/admin/albums/${albumId}/pages`, staffToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        pageId: `missingpage${stamp}`,
        key: `album-projects/${albumId}/pages/missingpage${stamp}.jpg`,
        filename: "missing.jpg",
        contentType: "image/jpeg",
        revision: 1,
      }),
    });
    expect(missingPage.status).toBe(400);
    expect((await db().collection("albumProjects").doc(albumId).collection("pages").doc(`missingpage${stamp}`).get()).exists).toBe(false);

    const sent = await bodyOf<{ visibleToClient: boolean }>(
      await api(`/api/admin/albums/${albumId}/actions`, staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "send_for_review" }),
      }),
      200,
    );
    expect(sent.visibleToClient).toBe(true);
    const visible = await bodyOf<{ id: string }[]>(await api("/api/client/albums", clientToken), 200);
    expect(visible.map((album) => album.id)).toContain(albumId);
    const opened = await bodyOf<{ pages: { id: string; hasImage?: boolean; imageUrl?: string; imageKey?: string }[] }>(
      await api(`/api/client/albums/${albumId}`, clientToken),
      200,
    );
    expect(opened.pages[0]?.hasImage).toBe(true);
    expect(opened.pages[0]?.imageUrl).toBeUndefined();
    expect(opened.pages[0]?.imageKey).toBeUndefined();
    const preview = await api(`/api/client/albums/${albumId}/pages/${opened.pages[0]?.id}/preview?w=240`, clientToken);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type") ?? "").toMatch(/^image\//);
    expect((await api(`/api/client/albums/${albumId}`, otherToken)).status).toBe(403);
    const otherAlbums = await bodyOf<{ id: string }[]>(await api("/api/client/albums", otherToken), 200);
    expect(otherAlbums.some((album) => album.id === albumId)).toBe(false);
  });

  it("records one enquiry, lists packages, and keeps the clear confirmation from deleting records", async () => {
    const enquiry = {
      name: "Workflow Enquiry",
      phone: "9344131116",
      email: enquiryEmail,
      eventType: "Wedding",
      servicesInterestedIn: "Photography",
      venue: "Test venue",
      eventDate: "2026-12-20",
      message: `Workflow enquiry ${stamp}`,
    };
    const first = await api("/api/enquiries", null, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(enquiry),
    });
    expect(first.status).toBe(201);
    const second = await api("/api/enquiries", null, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(enquiry),
    });
    expect(second.status).toBe(201);
    expect(await enquiryCount(enquiryEmail)).toBe(1);

    const listed = await bodyOf<{ id: string; email: string }[]>(
      await api(`/api/admin/enquiries?q=${encodeURIComponent(enquiryEmail)}`, staffToken),
      200,
    );
    expect(listed).toHaveLength(1);
    enquiryId = listed[0].id;
    const updated = await bodyOf<{ status: string }>(
      await api(`/api/admin/enquiries/${enquiryId}`, staffToken, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "contacted", internalNotes: "Called the couple." }),
      }),
      200,
    );
    expect(updated.status).toBe("contacted");
    expect((await api("/api/admin/enquiries", clientToken)).status).toBe(403);

    const saved = await bodyOf<{ id: string; name: string }>(
      await api("/api/admin/packages", staffToken, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: `Workflow Package ${stamp}`, price: 1000, description: "Workflow package" }),
      }),
      200,
    );
    packageId = saved.id;
    packageIds.push(packageId);
    const packages = await bodyOf<{ id: string }[]>(await api("/api/admin/packages", staffToken), 200);
    expect(packages.some((item) => item.id === packageId)).toBe(true);
    expect((await api("/api/admin/packages", clientToken)).status).toBe(403);

    const records = await bodyOf<{ id: string; clientName: string }[]>(
      await api(`/api/admin/client-records?q=${encodeURIComponent(`Workflow Record ${stamp}`)}`, ownerToken),
      200,
    );
    expect(records.map((record) => record.id)).toContain(recordId);
    const staffClear = await api("/api/admin/client-records", staffToken, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: "CLEAR 1" }),
    });
    expect(staffClear.status).toBe(403);
    const wrong = await api("/api/admin/client-records", ownerToken, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: "CLEAR nope" }),
    });
    expect((await bodyOf<{ error?: string }>(wrong, 400)).error).toBe("Type CLEAR and the current record count to clear every client record.");
    expect((await db().collection("clientRecords").doc(recordId).get()).exists).toBe(true);
    expect((await db().collection("clients").doc(otherClientId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(otherEventId).get()).exists).toBe(true);
  });
});
