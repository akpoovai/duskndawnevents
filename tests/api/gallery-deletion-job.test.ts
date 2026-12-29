import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { GALLERY_DELETION_SYNC_MAX_OBJECTS } from "../../app/lib/studio/gallery-deletion-job";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let ownerToken = "";
let clientId = "";
let siblingClientId = "";

function db() {
  return getFirestore(createAdminApp());
}

async function seedEvent(id: string, client: string) {
  const now = Date.now();
  await db().collection("events").doc(id).set({
    name: id,
    clientId: client,
    clientName: "Job Client",
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    createdAt: now,
    updatedAt: now,
  });
}

async function seedAssets(eventId: string, count: number, keyPrefix: string) {
  const database = db();
  const now = Date.now();
  const writes: Promise<unknown>[] = [];
  for (let index = 0; index < count; index += 1) {
    writes.push(
      database.collection("events").doc(eventId).collection("assets").doc(`asset-${index}`).set({
        status: "completed",
        key: `dusk-r2-mock/ok/${keyPrefix}-${index}-${stamp}.jpg`,
        originalFilename: `photo-${index}.jpg`,
        createdAt: now,
      }),
    );
  }
  await Promise.all(writes);
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `gallery-job-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Owner" });
  clientId = await createPortalUser({ email: `gallery-job-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Client" });
  siblingClientId = await createPortalUser({ email: `gallery-job-sibling-${stamp}@dusk-dawn-test.example`, role: "client", name: "Sibling" });
  ownerToken = await emulatorToken(ownerId);
});

afterAll(async () => {
  await Promise.all([ownerId, clientId, siblingClientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("gallery deletion jobs", () => {
  it("deletes a small gallery synchronously with batch storage APIs", async () => {
    const eventId = `gallery-small-${stamp}`;
    await seedEvent(eventId, clientId);
    await seedAssets(eventId, 5, "small");

    const started = await api(`/api/admin/events/${eventId}`, ownerToken, { method: "DELETE" });
    const body = (await started.json()) as { deleted?: boolean; async?: boolean };
    expect(started.status).toBe(200);
    expect(body.deleted).toBe(true);
    expect(body.async).not.toBe(true);
    expect((await db().collection("events").doc(eventId).get()).exists).toBe(false);
  });

  it("runs a resumable job for a large gallery and keeps a sibling gallery intact", async () => {
    const eventId = `gallery-large-${stamp}`;
    const siblingEventId = `gallery-sibling-${stamp}`;
    await seedEvent(eventId, clientId);
    await seedEvent(siblingEventId, clientId);
    const objectCount = GALLERY_DELETION_SYNC_MAX_OBJECTS + 25;
    await seedAssets(eventId, objectCount, "large");
    await seedAssets(siblingEventId, 3, "sibling");

    const started = await api(`/api/admin/events/${eventId}`, ownerToken, { method: "DELETE" });
    const startBody = (await started.json()) as { async?: boolean; jobId?: string; totalFiles?: number };
    expect(started.status).toBe(200);
    expect(startBody.async).toBe(true);
    expect(startBody.jobId).toBeTruthy();
    expect(startBody.totalFiles).toBe(objectCount);

    let done = false;
    let guard = 0;
    while (!done && guard < 40) {
      guard += 1;
      const step = await api(`/api/admin/events/${eventId}/deletion-jobs/${startBody.jobId}`, ownerToken, { method: "POST" });
      const progress = (await step.json()) as { done?: boolean; deletedFiles?: number; status?: string; error?: string };
      expect(step.status).toBe(200);
      if (progress.status === "failed") throw new Error(progress.error ?? "Job failed");
      done = progress.done === true;
      if (!done) expect(Number(progress.deletedFiles ?? 0)).toBeLessThanOrEqual(objectCount);
    }
    expect(done).toBe(true);
    expect((await db().collection("events").doc(eventId).get()).exists).toBe(false);
    expect((await db().collection("events").doc(siblingEventId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(siblingEventId).collection("assets").get()).size).toBe(3);
    expect((await db().collection("users").doc(clientId).get()).exists).toBe(true);
  });

  it("retries storage failures in a job without touching another client gallery", async () => {
    const eventId = `gallery-retry-${stamp}`;
    const otherEventId = `gallery-retry-other-${stamp}`;
    await seedEvent(eventId, clientId);
    await seedEvent(otherEventId, siblingClientId);
    const objectCount = GALLERY_DELETION_SYNC_MAX_OBJECTS + 5;
    await seedAssets(eventId, objectCount - 1, "retry-ok");
    const database = db();
    await database.collection("events").doc(eventId).collection("assets").doc("asset-fail").set({
      status: "completed",
      key: `dusk-r2-mock/fail/retry-${stamp}.jpg`,
      originalFilename: "fail.jpg",
      createdAt: Date.now(),
    });
    await seedAssets(otherEventId, 2, "retry-other");

    const started = await api(`/api/admin/events/${eventId}`, ownerToken, { method: "DELETE" });
    const startBody = (await started.json()) as { jobId?: string };
    expect(started.status).toBe(200);

    let failed = false;
    for (let step = 0; step < 30; step += 1) {
      const progress = await api(`/api/admin/events/${eventId}/deletion-jobs/${startBody.jobId}`, ownerToken, { method: "POST" });
      const body = (await progress.json()) as { status?: string; done?: boolean };
      if (body.status === "failed") {
        failed = true;
        break;
      }
      if (body.done === true) break;
    }
    expect(failed).toBe(true);
    expect((await database.collection("events").doc(eventId).get()).exists).toBe(true);

    await database.collection("events").doc(eventId).collection("assets").doc("asset-fail").update({
      key: `dusk-r2-mock/missing/retry-${stamp}.jpg`,
    });

    let done = false;
    for (let step = 0; step < 30; step += 1) {
      const progress = await api(`/api/admin/events/${eventId}/deletion-jobs/${startBody.jobId}`, ownerToken, { method: "POST" });
      const body = (await progress.json()) as { done?: boolean; status?: string };
      expect(progress.status).toBe(200);
      if (body.status === "failed") throw new Error("Retry should not fail again");
      if (body.done === true) {
        done = true;
        break;
      }
    }
    expect(done).toBe(true);
    expect((await database.collection("events").doc(eventId).get()).exists).toBe(false);
    expect((await database.collection("events").doc(otherEventId).get()).exists).toBe(true);
  });
});