import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { clientRecordClearPhrase } from "../../app/lib/studio/client-record-clear";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
const firstId = `record-a-${stamp}`;
const secondId = `record-b-${stamp}`;
const laterId = `record-c-${stamp}`;
const eventId = `records-event-${stamp}`;

let ownerId = "";
let staffId = "";
let clientId = "";
let ownerToken = "";
let staffToken = "";

function db() {
  return getFirestore(createAdminApp());
}

function record(id: string, formerClientId: string, name: string) {
  const now = Date.now();
  return db().collection("clientRecords").doc(id).set({
    clientName: name,
    brideName: "",
    groomName: "",
    email: `${id}@dusk-dawn-test.example`,
    phone: "9344131116",
    weddingDate: "2026-12-20",
    status: "completed",
    formerClientId,
    createdAt: now,
    updatedAt: now,
  });
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `records-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Records Owner" });
  staffId = await createPortalUser({ email: `records-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Records Staff" });
  clientId = await createPortalUser({ email: `records-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Records Client" });
  ownerToken = await emulatorToken(ownerId);
  staffToken = await emulatorToken(staffId);
  const now = Date.now();
  await db().collection("events").doc(eventId).set({
    name: "Records gallery",
    clientId,
    clientName: "Records Client",
    type: "Wedding",
    date: "2026-12-20",
    status: "upcoming",
    selectionsLocked: false,
    createdAt: now,
    updatedAt: now,
  });
  await db().collection("events").doc(eventId).collection("assets").doc("photo").set({
    status: "completed",
    key: `dusk-r2-mock/ok/records-${stamp}.jpg`,
    createdAt: now,
  });
  await db().collection("events").doc(eventId).collection("payments").doc("paid").set({
    eventId,
    clientId,
    amount: 1000,
    receiptNumber: "DD-RECORDS",
    createdAt: now,
  });
  await db().collection("clients").doc(clientId).collection("documents").doc("contract").set({
    eventId,
    name: "Contract",
    key: `clients/${clientId}/contract.pdf`,
    createdAt: now,
  });
});

afterAll(async () => {
  const database = db();
  await Promise.all([firstId, secondId, laterId].map((id) => database.collection("clientRecords").doc(id).delete().catch(() => undefined)));
  const assets = await database.collection("events").doc(eventId).collection("assets").listDocuments();
  const payments = await database.collection("events").doc(eventId).collection("payments").listDocuments();
  await Promise.all([...assets, ...payments].map((ref) => ref.delete()));
  await database.collection("events").doc(eventId).delete().catch(() => undefined);
  const documents = await database.collection("clients").doc(clientId).collection("documents").listDocuments();
  await Promise.all(documents.map((ref) => ref.delete()));
  await Promise.all([ownerId, staffId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

async function clearAll(token: string, confirm: string) {
  return api("/api/admin/client-records", token, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirm, clientId }),
  });
}

describe("clear every client record", () => {
  it("rejects a missing or wrong confirmation and leaves every record in place", async () => {
    await record(firstId, `former-a-${stamp}`, "Client A record");
    await record(secondId, `former-b-${stamp}`, "Client B record");
    const missing = await api("/api/admin/client-records", ownerToken, { method: "DELETE" });
    const wrong = await clearAll(ownerToken, "CLEAR");
    const narrow = await clearAll(ownerToken, clientRecordClearPhrase(1));
    expect(missing.status).toBe(400);
    expect(wrong.status).toBe(400);
    expect(narrow.status).toBe(400);
    for (const response of [missing, wrong, narrow]) {
      const body = (await response.json()) as { cleared?: number };
      expect(body.cleared).toBeUndefined();
    }
    expect((await db().collection("clientRecords").doc(firstId).get()).exists).toBe(true);
    expect((await db().collection("clientRecords").doc(secondId).get()).exists).toBe(true);
  });

  it("lets an owner clear every saved record and keeps accounts, galleries, and payments", async () => {
    const before = await db().collection("clientRecords").get();
    const response = await clearAll(ownerToken, clientRecordClearPhrase(before.size));
    const body = (await response.json()) as { cleared?: number };
    expect(response.status).toBe(200);
    expect(body.cleared).toBe(before.size);
    expect((await db().collection("clientRecords").doc(firstId).get()).exists).toBe(false);
    expect((await db().collection("clientRecords").doc(secondId).get()).exists).toBe(false);
    expect((await db().collection("clients").doc(clientId).get()).exists).toBe(true);
    expect((await db().collection("users").doc(clientId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(eventId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(eventId).collection("assets").doc("photo").get()).exists).toBe(true);
    expect((await db().collection("events").doc(eventId).collection("payments").doc("paid").get()).exists).toBe(true);
    expect((await db().collection("clients").doc(clientId).collection("documents").doc("contract").get()).exists).toBe(true);
  });

  it("does not let a stale confirmation remove a record added later", async () => {
    await record(laterId, `former-c-${stamp}`, "Later record");
    const stale = await clearAll(ownerToken, clientRecordClearPhrase(0));
    const body = (await stale.json()) as { cleared?: number; error?: string };
    expect(stale.status).toBe(400);
    expect(body.cleared).toBeUndefined();
    expect(body.error).toBe("Type CLEAR and the current record count to clear every client record.");
    expect((await db().collection("clientRecords").doc(laterId).get()).exists).toBe(true);
    expect((await db().collection("events").doc(eventId).get()).exists).toBe(true);

    const before = await db().collection("clientRecords").get();
    const retry = await clearAll(ownerToken, clientRecordClearPhrase(before.size));
    const retryBody = (await retry.json()) as { cleared?: number };
    expect(retry.status).toBe(200);
    expect(retryBody.cleared).toBe(before.size);
    expect((await db().collection("clientRecords").doc(laterId).get()).exists).toBe(false);
  });

  it("rejects staff and unauthenticated clears", async () => {
    await record(firstId, `former-a-${stamp}`, "Client A record");
    const count = (await db().collection("clientRecords").get()).size;
    const staff = await clearAll(staffToken, clientRecordClearPhrase(count));
    const anonymous = await api("/api/admin/client-records", null, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: clientRecordClearPhrase(count) }),
    });
    expect(staff.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect((await db().collection("clientRecords").doc(firstId).get()).exists).toBe(true);
    await db().collection("clientRecords").doc(firstId).delete();
  });
});
