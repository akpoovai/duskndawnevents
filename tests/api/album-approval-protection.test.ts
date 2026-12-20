import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const ownerEmail = `approval-owner-${stamp}@dusk-dawn-test.example`;
const staffEmail = `approval-staff-${stamp}@dusk-dawn-test.example`;
const clientEmail = `approval-client-${stamp}@dusk-dawn-test.example`;
const otherEmail = `approval-other-${stamp}@dusk-dawn-test.example`;
const revisionNote = `Move the portrait ${stamp}`;
const reopenReason = `Couple asked for another review ${stamp}`;

let ownerId = "";
let staffId = "";
let clientId = "";
let otherId = "";
let ownerToken = "";
let staffToken = "";
let clientToken = "";
let otherToken = "";
let eventId = "";
let albumId = "";
let pageA = "";
let pageB = "";
let pageAKey = "";
let pageBKey = "";
let pageARevision = 0;
let approvedAt = 0;
let approvedVersion = 0;
let reviewVersion = 0;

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

type StoredPage = {
  id: string;
  pageStatus?: string;
  approvedAt?: number | null;
  changesRequestedAt?: number | null;
  imageKey?: string;
  revision?: number;
  feedbackHistory?: { comment?: string; status?: string }[];
};

async function albumDoc() {
  const snap = await db().collection("albumProjects").doc(albumId).get();
  return (snap.data() ?? {}) as Record<string, unknown>;
}

async function pageDocs(): Promise<StoredPage[]> {
  const snap = await db().collection("albumProjects").doc(albumId).collection("pages").get();
  return snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<StoredPage, "id">) }));
}

async function addPage(filename: string) {
  const presigned = await bodyOf<{ pageId: string; key: string; revision: number }>(
    await post(`/api/admin/albums/${albumId}/pages`, ownerToken, {
      filename,
      contentType: "image/jpeg",
      size: 1200,
    }),
    200,
  );
  expect(
    (
      await post(`/api/admin/albums/${albumId}/pages`, ownerToken, {
        action: "complete",
        pageId: presigned.pageId,
        key: presigned.key,
        filename,
        contentType: "image/jpeg",
        revision: presigned.revision,
      })
    ).status,
  ).toBe(200);
  return presigned;
}

describe("final album approval protection", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Approval Owner" });
    staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Approval Staff" });
    clientId = await createPortalUser({ email: clientEmail, role: "client", name: "Approval Client" });
    otherId = await createPortalUser({ email: otherEmail, role: "client", name: "Approval Other" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);

    const gallery = await bodyOf<{ event: { id: string } }>(
      await post("/api/admin/gallery-workflow", ownerToken, { clientId }),
      200,
    );
    eventId = gallery.event.id;
    const created = await bodyOf<{ id: string }>(
      await post("/api/admin/albums", ownerToken, {
        clientId,
        eventId,
        title: `Approval album ${stamp}`,
        internalDescription: "Keep this note",
      }),
      200,
    );
    albumId = created.id;
    const first = await addPage(`approval-a-${stamp}.jpg`);
    const second = await addPage(`approval-b-${stamp}.jpg`);
    pageA = first.pageId;
    pageB = second.pageId;
    pageAKey = first.key;
    pageBKey = second.key;
    pageARevision = first.revision;
    expect(
      (await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "send_for_review" })).status,
    ).toBe(200);
    const revision = await post(`/api/client/albums/${albumId}`, clientToken, {
      action: "request_changes",
      pageId: pageA,
      comment: revisionNote,
    });
    expect(revision.status).toBe(200);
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
      const collections = await event.listCollections();
      for (const collection of collections) {
        const snap = await collection.get();
        await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
      }
      await event.delete().catch(() => undefined);
    }
    await Promise.all([ownerId, staffId, clientId, otherId].filter(Boolean).map((id) => deletePortalUser(id)));
  });

  it("rejects final approval while a page is still unapproved", async () => {
    expect((await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId: pageA })).status).toBe(200);
    const rejected = await bodyOf<{ error: string }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "final_approval" }),
      400,
    );
    expect(rejected.error).toBe("Approve every page before final album approval.");
    const stored = await albumDoc();
    expect(stored.reviewStatus).not.toBe("finally_approved");
    expect(stored.finalApprovedAt ?? null).toBeNull();
    expect(stored.finalApprovedVersion ?? null).toBeNull();
  });

  it("records final approval only after every page is approved", async () => {
    expect((await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId: pageB })).status).toBe(200);
    const pending = await bodyOf<{ reviewStatus: string }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId: pageB }),
      200,
    );
    expect(pending.reviewStatus).toBe("awaiting_final_approval");
    const approved = await bodyOf<{
      reviewStatus: string;
      finalApprovedAt: number;
      finalApprovedVersion: number;
      reviewVersion: number;
      productionStatus: string;
    }>(await post(`/api/client/albums/${albumId}`, clientToken, { action: "final_approval" }), 200);
    expect(approved.reviewStatus).toBe("finally_approved");
    expect(approved.productionStatus).toBe("not_started");
    expect(approved.finalApprovedAt).toBeGreaterThan(0);
    expect(approved.finalApprovedVersion).toBe(approved.reviewVersion);
    approvedAt = approved.finalApprovedAt;
    approvedVersion = approved.finalApprovedVersion;
    reviewVersion = approved.reviewVersion;
    const stored = await albumDoc();
    expect(stored.finalApprovedAt).toBe(approvedAt);
    expect(stored.finalApprovedVersion).toBe(approvedVersion);
    expect(stored.title).toBe(`Approval album ${stamp}`);
    expect(stored.internalDescription).toBe("Keep this note");
    const event = await db().collection("events").doc(eventId).get();
    expect(event.data()?.downloadsEnabled).toBe(false);
  });

  it("rejects send for review after final approval without clearing it", async () => {
    const staffSend = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "send_for_review" }),
      400,
    );
    expect(staffSend.error).toBe("This album is finally approved. An owner must reopen it before it can be sent for review.");
    const ownerSend = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "send_for_review" }),
      400,
    );
    expect(ownerSend.error).toBe(staffSend.error);
    const stored = await albumDoc();
    expect(stored.reviewStatus).toBe("finally_approved");
    expect(stored.finalApprovedAt).toBe(approvedAt);
    expect(stored.finalApprovedVersion).toBe(approvedVersion);
    expect(stored.reviewVersion).toBe(reviewVersion);
    const pages = await pageDocs();
    expect(pages.every((page) => page.pageStatus === "approved")).toBe(true);
  });

  it("keeps staff, clients, and anonymous callers from changing the locked approval", async () => {
    expect((await post(`/api/admin/albums/${albumId}/actions`, null, { action: "send_for_review" })).status).toBe(401);
    expect((await post(`/api/admin/albums/${albumId}/actions`, null, { action: "reopen", reason: reopenReason })).status).toBe(401);
    expect((await post(`/api/admin/albums/${albumId}/actions`, clientToken, { action: "reopen", reason: reopenReason })).status).toBe(403);
    expect((await post(`/api/admin/albums/${albumId}/actions`, otherToken, { action: "send_for_review" })).status).toBe(403);
    const staffReopen = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, staffToken, { action: "reopen", reason: reopenReason }),
      403,
    );
    expect(staffReopen.error).toBe("Owner access is required.");
    const clientBypass = await bodyOf<{ error: string }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "reopen", reason: reopenReason }),
      400,
    );
    expect(clientBypass.error).toBe("Unknown action.");
    const pageBypass = await bodyOf<{ error: string }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId: pageA }),
      400,
    );
    expect(pageBypass.error).toBe("Album is finally approved.");
    expect(
      (await post(`/api/client/albums/${albumId}`, otherToken, { action: "final_approval" })).status,
    ).toBe(403);
    const emptyReason = await bodyOf<{ error: string }>(
      await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "reopen", reason: "   " }),
      400,
    );
    expect(emptyReason.error).toBe("A reason is required to reopen approval.");
    const stored = await albumDoc();
    expect(stored.reviewStatus).toBe("finally_approved");
    expect(stored.finalApprovedAt).toBe(approvedAt);
    expect(stored.finalApprovedVersion).toBe(approvedVersion);
  });

  it("lets an owner reopen approval and reset every page without deleting history", async () => {
    const beforePages = await pageDocs();
    const beforeHistory = beforePages.find((page) => page.id === pageA)?.feedbackHistory ?? [];
    expect(beforeHistory.some((row: { comment?: string }) => row.comment === revisionNote)).toBe(true);
    const beforeActivity = await db().collection("clients").doc(clientId).collection("activity").get();
    expect(beforeActivity.docs.some((doc) => doc.data().type === "album_finally_approved")).toBe(true);

    const reopened = await bodyOf<{
      reviewStatus: string;
      finalApprovedAt: number | null;
      finalApprovedVersion: number | null;
      productionStatus: string;
      reopenReason: string;
      title: string;
      reviewVersion: number;
    }>(await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "reopen", reason: reopenReason }), 200);
    expect(reopened.reviewStatus).toBe("awaiting_client_review");
    expect(reopened.finalApprovedAt).toBeNull();
    expect(reopened.finalApprovedVersion).toBeNull();
    expect(reopened.productionStatus).toBe("not_started");
    expect(reopened.reopenReason).toBe(reopenReason);
    expect(reopened.title).toBe(`Approval album ${stamp}`);
    expect(reopened.reviewVersion).toBe(reviewVersion);

    const stored = await albumDoc();
    expect(stored.internalDescription).toBe("Keep this note");
    expect(stored.visibleToClient).toBe(true);
    expect(stored.sentForReviewAt).toBeGreaterThan(0);
    const pages = await pageDocs();
    expect(pages).toHaveLength(2);
    for (const page of pages) {
      expect(page.pageStatus).toBe("awaiting_review");
      expect(page.approvedAt ?? null).toBeNull();
      expect(page.changesRequestedAt ?? null).toBeNull();
    }
    const revised = pages.find((page) => page.id === pageA);
    expect(revised?.imageKey).toBe(pageAKey);
    expect(revised?.revision).toBe(pageARevision);
    expect(revised?.feedbackHistory).toEqual(beforeHistory);
    expect(pages.find((page) => page.id === pageB)?.imageKey).toBe(pageBKey);

    const activity = await db().collection("clients").doc(clientId).collection("activity").get();
    expect(activity.docs.some((doc) => doc.data().type === "album_finally_approved")).toBe(true);
    expect(activity.docs.some((doc) => doc.data().type === "album_reopened")).toBe(true);
    expect(activity.size).toBeGreaterThan(beforeActivity.size);
  });

  it("shows the client an album awaiting review and allows a new approval", async () => {
    const visible = await bodyOf<{ album: { reviewStatus: string; finalApprovedAt: number | null }; pages: { id: string; pageStatus: string }[] }>(
      await api(`/api/client/albums/${albumId}`, clientToken),
      200,
    );
    expect(visible.album.reviewStatus).toBe("awaiting_client_review");
    expect(visible.album.finalApprovedAt).toBeNull();
    expect(visible.pages.every((page) => page.pageStatus === "awaiting_review")).toBe(true);

    expect((await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId: pageA })).status).toBe(200);
    const ready = await bodyOf<{ reviewStatus: string }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "approve", pageId: pageB }),
      200,
    );
    expect(ready.reviewStatus).toBe("awaiting_final_approval");
    const again = await bodyOf<{ reviewStatus: string; finalApprovedAt: number; finalApprovedVersion: number }>(
      await post(`/api/client/albums/${albumId}`, clientToken, { action: "final_approval" }),
      200,
    );
    expect(again.reviewStatus).toBe("finally_approved");
    expect(again.finalApprovedAt).toBeGreaterThan(0);
    expect(again.finalApprovedVersion).toBe(reviewVersion);
    const revised = (await pageDocs()).find((page) => page.id === pageA);
    expect((revised?.feedbackHistory as { comment?: string }[]).some((row) => row.comment === revisionNote)).toBe(true);
  });
});
