import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const keptMessage = "The client files could not be removed. The client and its records were kept.";

let ownerId = "";
let staffId = "";
let callerClientId = "";
let ownerToken = "";
let staffToken = "";
let callerToken = "";

const createdUsers: string[] = [];
const createdEvents: string[] = [];

function db() {
  return getFirestore(createAdminApp());
}

function auth() {
  return getAuth(createAdminApp());
}

async function seedClient(slug: string, displayName: string, assetKey: string) {
  const clientId = await createPortalUser({
    email: `permanent-${slug}-${stamp}@dusk-dawn-test.example`,
    role: "client",
    name: displayName,
  });
  createdUsers.push(clientId);
  const eventId = `perm-${slug}-${stamp}`;
  createdEvents.push(eventId);
  const now = Date.now();
  await db().collection("clients").doc(clientId).set({
    name: displayName,
    email: `permanent-${slug}-${stamp}@dusk-dawn-test.example`,
    phone: "9344131116",
    status: "active",
    profilePhotoKey: `dusk-r2-mock/ok/${slug}-profile.jpg`,
    createdAt: now,
    updatedAt: now,
  }, { merge: true });
  await db().collection("events").doc(eventId).set({
    name: `${displayName} gallery`,
    clientId,
    clientName: displayName,
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    createdAt: now,
    updatedAt: now,
  });
  await db().collection("events").doc(eventId).collection("assets").doc("photo").set({
    key: assetKey,
    status: "completed",
    originalFilename: "photo.jpg",
  });
  await db().collection("events").doc(eventId).collection("payments").doc("payment").set({
    clientId,
    eventId,
    amount: 1500,
    method: "upi",
    reference: "REF-14",
    receiptNumber: `DD-${slug}`,
    receiptKey: `dusk-r2-mock/fail/${slug}-receipt`,
    createdBy: ownerId,
  });
  await db().collection("clients").doc(clientId).collection("documents").doc("invoice").set({
    clientId,
    name: "Invoice",
    type: "invoice",
    key: `dusk-r2-mock/fail/${slug}-invoice`,
  });
  await db().collection("activityLogs").doc(`activity-${slug}-${stamp}`).set({
    clientId,
    eventId,
    type: "payment_recorded",
    createdAt: now,
  });
  await db().collection("clients").doc(clientId).collection("activity").doc("entry").set({
    type: "payment_recorded",
    eventId,
    createdAt: now,
  });
  await db().collection("clients").doc(clientId).collection("staffNotes").doc("note").set({ text: "Private note", createdAt: now });
  await db().collection("clients").doc(clientId).collection("communications").doc("message").set({ body: "Hello", createdAt: now });
  await db().collection("albumProjects").doc(`album-${slug}-${stamp}`).set({ clientId, eventId, title: "Album" });
  await db().collection("albumProjects").doc(`album-${slug}-${stamp}`).collection("pages").doc("page").set({
    imageKey: `dusk-r2-mock/ok/${slug}-page.jpg`,
  });
  await db().collection("clientPortalNotifications").doc(`notice-${slug}-${stamp}`).set({
    clientId,
    albumId: eventId,
    title: "Gallery",
  });
  await db().collection("enquiries").doc(`enquiry-${slug}-${stamp}`).set({
    convertedClientId: clientId,
    name: displayName,
    email: `permanent-${slug}-${stamp}@dusk-dawn-test.example`,
  });
  return { clientId, eventId };
}

function removeClient(token: string | null, clientId: string, name: string) {
  return api(`/api/admin/clients/${clientId}/permanent`, token, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirmName: name, recordStatus: "completed" }),
  });
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `permanent-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Permanent Owner" });
  staffId = await createPortalUser({ email: `permanent-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Permanent Staff" });
  callerClientId = await createPortalUser({ email: `permanent-caller-${stamp}@dusk-dawn-test.example`, role: "client", name: "Caller Client" });
  createdUsers.push(ownerId, staffId, callerClientId);
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  callerToken = await emulatorToken(callerClientId);
});

afterAll(async () => {
  const database = db();
  for (const eventId of createdEvents) {
    for (const name of ["assets", "payments", "albums", "albumRevisions", "subGalleries", "selections", "favourites"]) {
      const refs = await database.collection("events").doc(eventId).collection(name).listDocuments();
      await Promise.all(refs.map((ref) => ref.delete()));
    }
    await database.collection("events").doc(eventId).delete().catch(() => undefined);
  }
  for (const clientId of createdUsers) {
    for (const name of ["documents", "activity", "staffNotes", "communications"]) {
      const refs = await database.collection("clients").doc(clientId).collection(name).listDocuments();
      await Promise.all(refs.map((ref) => ref.delete()));
    }
    const records = await database.collection("clientRecords").where("formerClientId", "==", clientId).get();
    await Promise.all(records.docs.map((doc) => doc.ref.delete()));
    await database.collection("clients").doc(clientId).delete().catch(() => undefined);
  }
  for (const slug of ["kept", "success", "retry", "timeout"]) {
    await database.collection("activityLogs").doc(`activity-${slug}-${stamp}`).delete().catch(() => undefined);
    await database.collection("clientPortalNotifications").doc(`notice-${slug}-${stamp}`).delete().catch(() => undefined);
    await database.collection("enquiries").doc(`enquiry-${slug}-${stamp}`).delete().catch(() => undefined);
    const pages = await database.collection("albumProjects").doc(`album-${slug}-${stamp}`).collection("pages").listDocuments();
    await Promise.all(pages.map((ref) => ref.delete()));
    await database.collection("albumProjects").doc(`album-${slug}-${stamp}`).delete().catch(() => undefined);
  }
  await Promise.all(createdUsers.map((uid) => deletePortalUser(uid)));
});

describe("permanent client deletion", () => {
  let keptId = "";
  let successId = "";
  let retryId = "";
  let timeoutId = "";
  let successEvent = "";
  let retryEvent = "";
  let keptEvent = "";

  beforeAll(async () => {
    const kept = await seedClient("kept", "Kept Client", "dusk-r2-mock/ok/kept-photo.jpg");
    const success = await seedClient("success", "Success Client", "dusk-r2-mock/ok/success-photo.jpg");
    const retry = await seedClient("retry", "Retry Client", "dusk-r2-mock/fail/retry-photo.jpg");
    const timeout = await seedClient("timeout", "Timeout Client", "dusk-r2-mock/timeout/timeout-photo.jpg");
    keptId = kept.clientId;
    keptEvent = kept.eventId;
    successId = success.clientId;
    successEvent = success.eventId;
    retryId = retry.clientId;
    retryEvent = retry.eventId;
    timeoutId = timeout.clientId;
  });

  it("rejects signed-out, staff, and client callers", async () => {
    const signedOut = await removeClient(null, keptId, "Kept Client");
    const staff = await removeClient(staffToken, keptId, "Kept Client");
    const client = await removeClient(callerToken, keptId, "Kept Client");
    expect(signedOut.status).toBe(401);
    expect(staff.status).toBe(403);
    expect(client.status).toBe(403);
    expect((await db().collection("clients").doc(keptId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(keptEvent).get()).exists).toBe(true);
  });

  it("rejects a confirmation that does not match the client", async () => {
    const response = await removeClient(ownerToken, keptId, "Someone Else");
    expect(response.status).toBe(400);
    expect((await db().collection("clients").doc(keptId).get()).exists).toBe(true);
  });

  it("keeps the client when storage fails or times out", async () => {
    const failed = await removeClient(ownerToken, retryId, "Retry Client");
    const failedBody = (await failed.json()) as { error?: string; success?: boolean };
    expect(failed.status).toBe(503);
    expect(failedBody.success).not.toBe(true);
    expect(failedBody.error).toBe(keptMessage);
    expect((await db().collection("clients").doc(retryId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(retryEvent).collection("assets").doc("photo").get()).exists).toBe(true);
    expect((await db().collection("events").doc(retryEvent).collection("payments").doc("payment").get()).exists).toBe(true);
    expect((await auth().getUser(retryId)).disabled).toBe(true);

    const timedOut = await removeClient(ownerToken, timeoutId, "Timeout Client");
    const timedOutBody = (await timedOut.json()) as { error?: string; success?: boolean };
    expect(timedOut.status).toBe(503);
    expect(timedOutBody.success).not.toBe(true);
    expect(timedOutBody.error).toBe(keptMessage);
    expect((await db().collection("clients").doc(timeoutId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(`perm-timeout-${stamp}`).collection("assets").doc("photo").get()).exists).toBe(true);
  });

  it("retries after the storage failure and still keeps payments, documents, and activity", async () => {
    await db().collection("events").doc(retryEvent).collection("assets").doc("photo").update({
      key: "dusk-r2-mock/ok/retry-photo.jpg",
    });
    const response = await removeClient(ownerToken, retryId, "Retry Client");
    const body = (await response.json()) as { success?: boolean; partial?: boolean; recordId?: string };
    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.partial).toBe(false);
    expect(typeof body.recordId).toBe("string");
    expect((await db().collection("clients").doc(retryId).get()).exists).toBe(false);
    expect((await db().collection("events").doc(retryEvent).get()).exists).toBe(false);
    const payment = await db().collection("events").doc(retryEvent).collection("payments").doc("payment").get();
    expect(payment.exists).toBe(true);
    expect(payment.data()?.receiptKey).toBe(`dusk-r2-mock/fail/retry-receipt`);
    expect((await db().collection("clients").doc(retryId).collection("documents").doc("invoice").get()).exists).toBe(true);
    expect((await db().collection("activityLogs").doc(`activity-retry-${stamp}`).get()).exists).toBe(true);
    expect((await db().collection("clients").doc(retryId).collection("activity").doc("entry").get()).exists).toBe(true);
    expect((await db().collection("enquiries").doc(`enquiry-retry-${stamp}`).get()).exists).toBe(true);
    expect((await db().collection("clients").doc(keptId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(keptEvent).collection("assets").doc("photo").get()).exists).toBe(true);
  });

  it("lets the owner delete a disposable client and leaves another client untouched", async () => {
    const response = await removeClient(ownerToken, successId, "Success Client");
    const body = (await response.json()) as { success?: boolean; message?: string; recordId?: string };
    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe("Client permanently deleted. The client record, payments, activity, and documents were kept.");
    const records = await db().collection("clientRecords").where("formerClientId", "==", successId).get();
    expect(records.size).toBe(1);
    expect(records.docs[0].id).toBe(body.recordId);
    expect((await db().collection("clients").doc(successId).get()).exists).toBe(false);
    expect((await db().collection("users").doc(successId).get()).exists).toBe(false);
    await expect(auth().getUser(successId)).rejects.toMatchObject({ code: "auth/user-not-found" });
    expect((await db().collection("events").doc(successEvent).get()).exists).toBe(false);
    expect((await db().collection("events").doc(successEvent).collection("assets").doc("photo").get()).exists).toBe(false);
    expect((await db().collection("albumProjects").doc(`album-success-${stamp}`).get()).exists).toBe(false);
    expect((await db().collection("clientPortalNotifications").doc(`notice-success-${stamp}`).get()).exists).toBe(false);
    expect((await db().collection("clients").doc(successId).collection("staffNotes").doc("note").get()).exists).toBe(false);
    const payment = await db().collection("events").doc(successEvent).collection("payments").doc("payment").get();
    expect(payment.exists).toBe(true);
    expect(payment.data()?.amount).toBe(1500);
    expect(payment.data()?.receiptKey).toBe("dusk-r2-mock/fail/success-receipt");
    expect((await db().collection("clients").doc(successId).collection("documents").doc("invoice").get()).exists).toBe(true);
    expect((await db().collection("activityLogs").doc(`activity-success-${stamp}`).get()).exists).toBe(true);
    expect((await db().collection("clients").doc(keptId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(keptEvent).get()).exists).toBe(true);
    expect((await db().collection("events").doc(keptEvent).collection("payments").doc("payment").get()).exists).toBe(true);
    expect((await db().collection("enquiries").doc(`enquiry-kept-${stamp}`).get()).exists).toBe(true);
  });
});
