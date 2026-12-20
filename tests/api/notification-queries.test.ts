import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, assertIsolatedTarget, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let staffId = "";
let clientId = "";
let otherId = "";
let ownerToken = "";
let staffToken = "";
let clientToken = "";
let otherToken = "";
const adminIds: string[] = [];
const clientIds: string[] = [];
const otherIds: string[] = [];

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

describe("bounded notification queries", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `e5-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "E5 Owner" });
    staffId = await createPortalUser({ email: `e5-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "E5 Staff" });
    clientId = await createPortalUser({ email: `e5-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "E5 Client" });
    otherId = await createPortalUser({ email: `e5-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "E5 Other" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);

    const existing = await db().collection("adminNotifications").get();
    const now = Date.now();
    const adminToAdd = Math.max(0, 68 - existing.size);
    for (let index = 0; index < Math.max(adminToAdd, 12); index += 1) {
      const ref = await db().collection("adminNotifications").add({
        type: "reminder",
        reminderId: `e5-${stamp}-${index}`,
        title: `E5 Admin ${String(index).padStart(2, "0")}`,
        message: "Fixture",
        date: "",
        notifyAt: now - index,
        read: index % 5 === 0,
        readAt: index % 5 === 0 ? now : null,
        createdAt: now + 1000 - index,
        href: "",
      });
      adminIds.push(ref.id);
    }
    for (let index = 0; index < 70; index += 1) {
      const ref = await db().collection("clientPortalNotifications").add({
        clientId,
        albumId: `album-${stamp}`,
        type: "album_sent_for_review",
        title: `E5 Client ${String(index).padStart(2, "0")}`,
        message: "Fixture",
        href: "/client",
        read: index % 4 === 0,
        readAt: index % 4 === 0 ? now : null,
        createdAt: now - index,
      });
      clientIds.push(ref.id);
    }
    const other = await db().collection("clientPortalNotifications").add({
      clientId: otherId,
      albumId: `other-${stamp}`,
      type: "album_ready",
      title: "E5 Other 0",
      message: "Other",
      href: "/client",
      read: false,
      readAt: null,
      createdAt: now,
    });
    otherIds.push(other.id);
  });

  afterAll(async () => {
    await Promise.all(adminIds.map((id) => db().collection("adminNotifications").doc(id).delete().catch(() => undefined)));
    await Promise.all([...clientIds, ...otherIds].map((id) => db().collection("clientPortalNotifications").doc(id).delete().catch(() => undefined)));
    await Promise.all([ownerId, staffId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("returns the newest admin notifications and a full unread count for owner and staff", async () => {
    const stored = await db().collection("adminNotifications").get();
    const unread = stored.docs.filter((doc) => doc.data().read !== true).length;
    const owner = await bodyOf<{ items: { title: string; createdAt: number; read: boolean }[]; unread: number }>(
      await api("/api/admin/notifications", ownerToken),
      200,
    );
    const staff = await bodyOf<{ items: { createdAt: number }[]; unread: number }>(await api("/api/admin/notifications", staffToken), 200);
    expect(owner.items).toHaveLength(40);
    expect(staff.items).toHaveLength(40);
    expect(owner.unread).toBe(unread);
    expect(staff.unread).toBe(unread);
    expect(owner.items.every((row, index, rows) => index === 0 || rows[index - 1].createdAt >= row.createdAt)).toBe(true);
    expect(owner.items[0]?.title).toBe("E5 Admin 00");
    expect((await api("/api/admin/notifications", clientToken)).status).toBe(403);
    expect((await api("/api/admin/notifications", null)).status).toBe(401);
  });

  it("returns only the signed-in client's newest notifications", async () => {
    const client = await bodyOf<{ items: { title: string; createdAt: number }[]; unread: number }>(
      await api("/api/client/notifications", clientToken),
      200,
    );
    expect(client.items).toHaveLength(50);
    expect(client.items[0]?.title).toBe("E5 Client 00");
    expect(client.items.at(-1)?.title).toBe("E5 Client 49");
    expect(client.unread).toBe(52);
    expect(client.items.every((row, index, rows) => index === 0 || rows[index - 1].createdAt >= row.createdAt)).toBe(true);

    const other = await bodyOf<{ items: { title: string }[] }>(await api("/api/client/notifications", otherToken), 200);
    expect(other.items.map((row) => row.title)).toEqual(["E5 Other 0"]);
    expect((await api("/api/client/notifications", ownerToken)).status).toBe(403);
    expect((await api("/api/client/notifications", null)).status).toBe(401);
  });

  it("marks one notification read and keeps unread counts accurate", async () => {
    const before = await bodyOf<{ items: { id: string; read: boolean }[]; unread: number }>(
      await api("/api/client/notifications", clientToken),
      200,
    );
    const unreadRow = before.items.find((row) => !row.read);
    expect(unreadRow?.id).toBeTruthy();
    expect((await api(`/api/client/notifications/${unreadRow?.id}`, clientToken, { method: "PATCH" })).status).toBe(200);
    const after = await bodyOf<{ items: { id: string; read: boolean }[]; unread: number }>(
      await api("/api/client/notifications", clientToken),
      200,
    );
    expect(after.unread).toBe(before.unread - 1);
    expect(after.items.find((row) => row.id === unreadRow?.id)?.read).toBe(true);
    const remaining = after.items.find((row) => !row.read);
    expect(remaining?.id).toBeTruthy();
    expect((await api(`/api/client/notifications/${remaining?.id}`, otherToken, { method: "PATCH" })).ok).toBe(false);
    const unchanged = await bodyOf<{ unread: number }>(await api("/api/client/notifications", clientToken), 200);
    expect(unchanged.unread).toBe(after.unread);
  });
});
