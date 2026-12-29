import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const ownerEmail = `event-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `event-staff-${stamp}@dusk-dawn-test.example`;

let ownerId = "";
let staffId = "";
let clientId = "";
let otherClientId = "";
let ownerToken = "";
let staffToken = "";

const keptIds = {
  events: [] as string[],
  projects: [] as string[],
  jobs: [] as string[],
  uploads: [] as string[],
  notices: [] as string[],
  portalNotes: [] as string[],
  activity: [] as string[],
};

function db() {
  return getFirestore(createAdminApp());
}

function eventId(name: string) {
  const id = `event-${name}-${stamp}`;
  keptIds.events.push(id);
  return id;
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Event Owner" });
  staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Event Staff" });
  clientId = await createPortalUser({ email: `event-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Event Client" });
  otherClientId = await createPortalUser({ email: `event-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "Other Client" });
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
});

afterAll(async () => {
  const database = db();
  for (const id of keptIds.events) {
    const names = ["assets", "selections", "favourites", "subGalleries", "members", "downloadHistory", "albums", "albumRevisions", "uploadIdempotency", "payments"];
    for (const name of names) {
      const refs = await database.collection("events").doc(id).collection(name).listDocuments();
      await Promise.all(refs.map((ref) => ref.delete()));
    }
    await database.collection("events").doc(id).delete().catch(() => undefined);
  }
  await Promise.all(keptIds.projects.map(async (id) => {
    const pages = await database.collection("albumProjects").doc(id).collection("pages").listDocuments();
    await Promise.all(pages.map((ref) => ref.delete()));
    await database.collection("albumProjects").doc(id).delete().catch(() => undefined);
  }));
  await Promise.all([
    ...keptIds.jobs.map((id) => database.collection("downloadJobs").doc(id).delete().catch(() => undefined)),
    ...keptIds.uploads.map((id) => database.collection("uploadAssets").doc(id).delete().catch(() => undefined)),
    ...keptIds.notices.map((id) => database.collection("adminNotifications").doc(id).delete().catch(() => undefined)),
    ...keptIds.portalNotes.map((id) => database.collection("clientPortalNotifications").doc(id).delete().catch(() => undefined)),
    ...keptIds.activity.map((id) => database.collection("activityLogs").doc(id).delete().catch(() => undefined)),
  ]);
  const documents = await database.collection("clients").doc(clientId).collection("documents").listDocuments();
  await Promise.all(documents.map((ref) => ref.delete()));
  await Promise.all([ownerId, staffId, clientId, otherClientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function seedEvent(id: string, client: string) {
  const now = Date.now();
  await db().collection("events").doc(id).set({
    name: id,
    clientId: client,
    clientName: "Event Client",
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    selectionsLocked: false,
    selectionEnabled: true,
    mediaCount: 1,
    createdAt: now,
    updatedAt: now,
  });
}

describe("event deletion", () => {
  it("lets an owner delete an event, its files, and its child records while keeping payment history", async () => {
    const id = eventId("ok");
    const unrelated = eventId("other");
    const projectId = `album-${stamp}`;
    const otherProjectId = `album-other-${stamp}`;
    const jobId = `job-${stamp}`;
    const otherJobId = `job-other-${stamp}`;
    const uploadId = `upload-${stamp}`;
    const noticeId = `notice-${stamp}`;
    const reminderId = `reminder-${stamp}`;
    const portalId = `portal-${stamp}`;
    const otherPortalId = `portal-other-${stamp}`;
    const activityId = `activity-${stamp}`;
    keptIds.projects.push(projectId, otherProjectId);
    keptIds.jobs.push(jobId, otherJobId);
    keptIds.uploads.push(uploadId);
    keptIds.notices.push(noticeId, reminderId);
    keptIds.portalNotes.push(portalId, otherPortalId);
    keptIds.activity.push(activityId);

    await seedEvent(id, clientId);
    await seedEvent(unrelated, otherClientId);
    const database = db();
    const now = Date.now();
    await database.collection("events").doc(id).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/ok/${stamp}.jpg`,
      originalFilename: "photo.jpg",
      createdAt: now,
    });
    await database.collection("events").doc(id).collection("assets").doc("gone").set({
      status: "completed",
      key: `dusk-r2-mock/missing/${stamp}.jpg`,
      originalFilename: "gone.jpg",
      createdAt: now,
    });
    await database.collection("events").doc(id).collection("assets").doc("uploading").set({
      status: "uploading",
      key: `dusk-r2-mock/ok/upload-${stamp}.jpg`,
      uploadId: "multipart-1",
      originalFilename: "upload.jpg",
      createdAt: now,
    });
    await database.collection("events").doc(id).collection("selections").doc("photo").set({ createdAt: now });
    await database.collection("events").doc(id).collection("favourites").doc("photo").set({ createdAt: now });
    await database.collection("events").doc(id).collection("subGalleries").doc("main").set({ name: "Main", sortOrder: 0, createdAt: now });
    await database.collection("events").doc(id).collection("members").doc(ownerId).set({ role: "owner", createdAt: now });
    await database.collection("events").doc(id).collection("downloadHistory").doc("history").set({ assetId: "photo", clientId, createdAt: now });
    await database.collection("events").doc(id).collection("albums").doc("primary").set({
      eventId: id,
      designKey: `dusk-r2-mock/ok/design-${stamp}.pdf`,
      createdAt: now,
    });
    await database.collection("events").doc(id).collection("albumRevisions").doc("rev").set({
      eventId: id,
      key: `dusk-r2-mock/missing/design-${stamp}.pdf`,
      createdAt: now,
    });
    await database.collection("events").doc(id).collection("uploadIdempotency").doc("once").set({ createdAt: now });
    await database.collection("events").doc(id).collection("payments").doc("paid").set({
      eventId: id,
      clientId,
      amount: 15000,
      method: "bank_transfer",
      reference: "UTR-TEST",
      receiptNumber: "DD-TEST",
      receiptKey: `dusk-r2-mock/ok/receipt-${stamp}.pdf`,
      createdAt: now,
    });
    await database.collection("uploadAssets").doc(uploadId).set({ eventId: id, key: `dusk-r2-mock/ok/lookup-${stamp}.jpg`, status: "completed" });
    await database.collection("downloadJobs").doc(jobId).set({ eventId: id, clientId, status: "ready", createdAt: now });
    await database.collection("downloadJobs").doc(otherJobId).set({ eventId: unrelated, clientId: otherClientId, status: "ready", createdAt: now });
    await database.collection("albumProjects").doc(projectId).set({ eventId: id, clientId, title: "Owned album", createdAt: now });
    await database.collection("albumProjects").doc(projectId).collection("pages").doc("page").set({
      imageKey: `dusk-r2-mock/ok/page-${stamp}.jpg`,
      createdAt: now,
    });
    await database.collection("albumProjects").doc(otherProjectId).set({ eventId: unrelated, clientId: otherClientId, title: "Other album", createdAt: now });
    await database.collection("adminNotifications").doc(noticeId).set({
      eventId: id,
      reminderId: id,
      href: `/admin/manage-clients/${clientId}/events/${id}`,
      createdAt: now,
    });
    await database.collection("adminNotifications").doc(reminderId).set({
      reminderId,
      href: "/admin/reminders",
      title: "Unrelated reminder",
      createdAt: now,
    });
    await database.collection("clientPortalNotifications").doc(portalId).set({ albumId: projectId, clientId, createdAt: now });
    await database.collection("clientPortalNotifications").doc(otherPortalId).set({ albumId: "other-album", clientId, createdAt: now });
    await database.collection("activityLogs").doc(activityId).set({ eventId: id, clientId, type: "payment_recorded", createdAt: now });
    await database.collection("clients").doc(clientId).collection("documents").doc("contract").set({
      eventId: id,
      key: `clients/${clientId}/contract.pdf`,
      name: "Contract",
      createdAt: now,
    });
    await database.collection("events").doc(unrelated).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/ok/other-${stamp}.jpg`,
      createdAt: now,
    });
    await database.collection("events").doc(unrelated).collection("payments").doc("paid").set({
      eventId: unrelated,
      amount: 5000,
      createdAt: now,
    });

    const response = await api(`/api/admin/events/${id}`, ownerToken, { method: "DELETE" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { deleted?: boolean };
    expect(body.deleted).toBe(true);

    expect((await database.collection("events").doc(id).get()).exists).toBe(false);
    for (const name of ["assets", "selections", "favourites", "subGalleries", "members", "downloadHistory", "albums", "albumRevisions", "uploadIdempotency"]) {
      expect((await database.collection("events").doc(id).collection(name).get()).size).toBe(0);
    }
    expect((await database.collection("events").doc(id).collection("payments").doc("paid").get()).exists).toBe(true);
    expect((await database.collection("uploadAssets").doc(uploadId).get()).exists).toBe(false);
    expect((await database.collection("downloadJobs").doc(jobId).get()).exists).toBe(false);
    expect((await database.collection("albumProjects").doc(projectId).get()).exists).toBe(false);
    expect((await database.collection("albumProjects").doc(projectId).collection("pages").doc("page").get()).exists).toBe(false);
    expect((await database.collection("adminNotifications").doc(noticeId).get()).exists).toBe(false);
    expect((await database.collection("clientPortalNotifications").doc(portalId).get()).exists).toBe(false);

    expect((await database.collection("events").doc(unrelated).get()).exists).toBe(true);
    expect((await database.collection("events").doc(unrelated).collection("assets").doc("photo").get()).exists).toBe(true);
    expect((await database.collection("events").doc(unrelated).collection("payments").doc("paid").get()).exists).toBe(true);
    expect((await database.collection("albumProjects").doc(otherProjectId).get()).exists).toBe(true);
    expect((await database.collection("downloadJobs").doc(otherJobId).get()).exists).toBe(true);
    expect((await database.collection("adminNotifications").doc(reminderId).get()).exists).toBe(true);
    expect((await database.collection("clientPortalNotifications").doc(otherPortalId).get()).exists).toBe(true);
    expect((await database.collection("activityLogs").doc(activityId).get()).exists).toBe(true);
    expect((await database.collection("clients").doc(clientId).get()).exists).toBe(true);
    expect((await database.collection("clients").doc(clientId).collection("documents").doc("contract").get()).exists).toBe(true);
    expect((await database.collection("clients").doc(otherClientId).get()).exists).toBe(true);
  });

  it("keeps the event when storage deletion fails and does not report success", async () => {
    const id = eventId("fail");
    await seedEvent(id, clientId);
    const database = db();
    await database.collection("events").doc(id).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/fail/${stamp}.jpg`,
      createdAt: Date.now(),
    });
    await database.collection("events").doc(id).collection("favourites").doc("photo").set({ createdAt: Date.now() });
    await database.collection("events").doc(id).collection("payments").doc("paid").set({ amount: 1000, eventId: id });

    const response = await api(`/api/admin/events/${id}`, ownerToken, { method: "DELETE" });
    const body = (await response.json()) as { deleted?: boolean; error?: string };
    expect(response.status).toBe(503);
    expect(body.deleted).not.toBe(true);
    expect(body.error).toBe("The event files could not be removed. The event and its records were kept.");
    expect((await database.collection("events").doc(id).get()).exists).toBe(true);
    expect((await database.collection("events").doc(id).collection("assets").doc("photo").get()).exists).toBe(true);
    expect((await database.collection("events").doc(id).collection("favourites").doc("photo").get()).exists).toBe(true);
    expect((await database.collection("events").doc(id).collection("payments").doc("paid").get()).exists).toBe(true);
  });

  it("keeps the event when storage deletion times out", async () => {
    const id = eventId("timeout");
    await seedEvent(id, clientId);
    const database = db();
    await database.collection("events").doc(id).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/timeout/${stamp}.jpg`,
      createdAt: Date.now(),
    });
    await database.collection("events").doc(id).collection("albums").doc("primary").set({ eventId: id, designKey: null });

    const response = await api(`/api/admin/events/${id}`, ownerToken, { method: "DELETE" });
    const body = (await response.json()) as { deleted?: boolean };
    expect(response.status).toBe(503);
    expect(body.deleted).not.toBe(true);
    expect((await database.collection("events").doc(id).get()).exists).toBe(true);
    expect((await database.collection("events").doc(id).collection("assets").doc("photo").get()).exists).toBe(true);
    expect((await database.collection("events").doc(id).collection("albums").doc("primary").get()).exists).toBe(true);
  });

  it("retries a partial cleanup without removing retained payments or unrelated records", async () => {
    const id = eventId("retry");
    const unrelated = eventId("retry-other");
    await seedEvent(id, clientId);
    await seedEvent(unrelated, otherClientId);
    const database = db();
    const now = Date.now();
    await database.collection("events").doc(id).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/timeout/retry-${stamp}.jpg`,
      createdAt: now,
    });
    await database.collection("events").doc(id).collection("favourites").doc("photo").set({ createdAt: now });
    await database.collection("events").doc(id).collection("selections").doc("photo").set({ createdAt: now });
    await database.collection("events").doc(id).collection("payments").doc("paid").set({ amount: 8000, eventId: id, receiptNumber: "DD-RETRY" });
    await database.collection("events").doc(unrelated).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/ok/retry-other-${stamp}.jpg`,
      createdAt: now,
    });

    const first = await api(`/api/admin/events/${id}`, ownerToken, { method: "DELETE" });
    const firstBody = (await first.json()) as { deleted?: boolean };
    expect(first.status).toBe(503);
    expect(firstBody.deleted).not.toBe(true);
    expect((await database.collection("events").doc(id).get()).exists).toBe(true);
    expect((await database.collection("events").doc(id).collection("favourites").doc("photo").get()).exists).toBe(true);

    await database.collection("events").doc(id).collection("assets").doc("photo").update({
      key: `dusk-r2-mock/missing/retry-${stamp}.jpg`,
    });
    await database.collection("events").doc(id).collection("favourites").doc("photo").delete();

    const second = await api(`/api/admin/events/${id}`, ownerToken, { method: "DELETE" });
    expect(second.status).toBe(200);
    const secondBody = (await second.json()) as { deleted?: boolean };
    expect(secondBody.deleted).toBe(true);
    expect((await database.collection("events").doc(id).get()).exists).toBe(false);
    expect((await database.collection("events").doc(id).collection("assets").doc("photo").get()).exists).toBe(false);
    expect((await database.collection("events").doc(id).collection("selections").doc("photo").get()).exists).toBe(false);
    expect((await database.collection("events").doc(id).collection("payments").doc("paid").get()).exists).toBe(true);
    expect((await database.collection("events").doc(unrelated).get()).exists).toBe(true);
    expect((await database.collection("events").doc(unrelated).collection("assets").doc("photo").get()).exists).toBe(true);
  });

  it("rejects unauthenticated event deletion and lets staff delete events", async () => {
    const id = eventId("denied");
    await seedEvent(id, clientId);
    const database = db();
    await database.collection("events").doc(id).collection("assets").doc("photo").set({
      status: "completed",
      key: `dusk-r2-mock/ok/denied-${stamp}.jpg`,
      createdAt: Date.now(),
    });
    const anonymous = await api(`/api/admin/events/${id}`, null, { method: "DELETE" });
    expect(anonymous.status).toBe(401);
    expect((await database.collection("events").doc(id).get()).exists).toBe(true);

    const staff = await api(`/api/admin/events/${id}`, staffToken, { method: "DELETE" });
    expect(staff.status).toBe(200);
    expect((await database.collection("events").doc(id).get()).exists).toBe(false);
    expect((await database.collection("events").doc(id).collection("assets").doc("photo").get()).exists).toBe(false);
  });
});
