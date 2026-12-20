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
let eventId = "";
let albumId = "";
let pageId = "";
let pageKey = "";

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

describe("album page preview delivery", () => {
  beforeAll(async () => {
    assertIsolatedTarget();
    ownerId = await createPortalUser({ email: `album-preview-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "Album Preview Owner" });
    staffId = await createPortalUser({ email: `album-preview-staff-${stamp}@dusk-dawn-test.example`, role: "staff", name: "Album Preview Staff" });
    clientId = await createPortalUser({ email: `album-preview-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "Album Preview Client" });
    otherId = await createPortalUser({ email: `album-preview-other-${stamp}@dusk-dawn-test.example`, role: "client", name: "Album Preview Other" });
    ownerToken = await emulatorToken(ownerId);
    staffToken = await emulatorToken(staffId);
    clientToken = await emulatorToken(clientId);
    otherToken = await emulatorToken(otherId);
    const created = await bodyOf<{ event: { id: string } }>(await post("/api/admin/gallery-workflow", ownerToken, { clientId }), 200);
    eventId = created.event.id;
    const album = await bodyOf<{ id: string }>(
      await post("/api/admin/albums", ownerToken, { clientId, eventId, title: `Preview album ${stamp}` }),
      200,
    );
    albumId = album.id;
    const presigned = await bodyOf<{ pageId: string; key: string; revision: number }>(
      await post(`/api/admin/albums/${albumId}/pages`, ownerToken, {
        action: "presign",
        filename: "page.jpg",
        contentType: "image/jpeg",
        size: 1200,
      }),
      200,
    );
    pageId = presigned.pageId;
    pageKey = presigned.key;
    expect(
      (
        await post(`/api/admin/albums/${albumId}/pages`, ownerToken, {
          action: "complete",
          pageId,
          key: pageKey,
          filename: "page.jpg",
          contentType: "image/jpeg",
          revision: presigned.revision,
        })
      ).status,
    ).toBe(200);
    expect((await post(`/api/admin/albums/${albumId}/actions`, ownerToken, { action: "send_for_review" })).status).toBe(200);
  });

  afterAll(async () => {
    if (albumId) {
      const pages = await db().collection("albumProjects").doc(albumId).collection("pages").get();
      await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
      await db().collection("albumProjects").doc(albumId).delete().catch(() => undefined);
    }
    if (eventId) {
      const ref = db().collection("events").doc(eventId);
      const collections = await ref.listCollections();
      for (const collection of collections) {
        const snap = await collection.get();
        await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
      }
      await ref.delete().catch(() => undefined);
    }
    await Promise.all([ownerId, staffId, clientId, otherId].filter(Boolean).map((uid) => deletePortalUser(uid)));
  });

  it("returns viewer pages without storage keys or original URLs", async () => {
    const clientAlbum = await bodyOf<{ pages: Record<string, unknown>[] }>(await api(`/api/client/albums/${albumId}`, clientToken), 200);
    const ownerAlbum = await bodyOf<{ pages: Record<string, unknown>[] }>(await api(`/api/admin/albums/${albumId}`, ownerToken), 200);
    const staffPages = await bodyOf<Record<string, unknown>[]>(await api(`/api/admin/albums/${albumId}/pages`, staffToken), 200);
    for (const page of [...clientAlbum.pages, ...ownerAlbum.pages, ...staffPages]) {
      expect(page.hasImage).toBe(true);
      expect(page.imageKey).toBeUndefined();
      expect(page.imageUrl).toBeUndefined();
      expect(JSON.stringify(page)).not.toContain("album-projects/");
      expect(JSON.stringify(page)).not.toContain("127.0.0.1:0");
    }
    const stored = await db().collection("albumProjects").doc(albumId).collection("pages").doc(pageId).get();
    expect(stored.data()?.imageKey).toBe(pageKey);
  });

  it("returns resized previews to the owning client, owner, and staff", async () => {
    for (const [path, token] of [
      [`/api/client/albums/${albumId}/pages/${pageId}/preview?w=240`, clientToken],
      [`/api/admin/albums/${albumId}/pages/${pageId}/preview?w=240`, ownerToken],
      [`/api/admin/albums/${albumId}/pages/${pageId}/preview?w=1280`, staffToken],
    ] as const) {
      const preview = await api(path, token);
      expect(preview.status, await preview.clone().text()).toBe(200);
      expect(preview.headers.get("content-type")).toMatch(/^image\//);
      expect(preview.headers.get("x-album-preview")).toBe("resized");
      expect(preview.headers.get("cache-control")).toBe("private, no-store");
      const bytes = Buffer.from(await preview.arrayBuffer());
      expect(bytes.byteLength).toBeGreaterThan(32);
      expect(bytes.byteLength).toBeLessThan(200_000);
    }
  });

  it("rejects another client, unauthenticated requests, and the wrong portal", async () => {
    expect((await api(`/api/client/albums/${albumId}`, otherToken)).status).toBe(403);
    expect((await api(`/api/client/albums/${albumId}/pages/${pageId}/preview?w=240`, otherToken)).status).toBe(403);
    expect((await api(`/api/client/albums/${albumId}/pages/${pageId}/preview?w=240`, null)).status).toBe(401);
    expect((await api(`/api/admin/albums/${albumId}/pages/${pageId}/preview?w=240`, null)).status).toBe(401);
    expect((await api(`/api/admin/albums/${albumId}/pages/${pageId}/preview?w=240`, clientToken)).status).toBe(403);
    expect((await api(`/api/client/albums/${albumId}/pages/${pageId}/preview?w=240`, staffToken)).status).toBe(403);
    expect((await api(`/api/client/albums/${albumId}/pages/missing-page/preview?w=240`, clientToken)).status).toBe(404);
    expect((await api(`/api/admin/albums/missing-album/pages/${pageId}/preview?w=240`, ownerToken)).status).toBe(404);
  });

  it("hides previews until the album is sent for client review", async () => {
    const hidden = await bodyOf<{ id: string }>(
      await post("/api/admin/albums", ownerToken, { clientId, eventId, title: `Hidden preview album ${stamp}` }),
      200,
    );
    const presigned = await bodyOf<{ pageId: string; key: string; revision: number }>(
      await post(`/api/admin/albums/${hidden.id}/pages`, ownerToken, {
        action: "presign",
        filename: "hidden.jpg",
        contentType: "image/jpeg",
        size: 1200,
      }),
      200,
    );
    expect(
      (
        await post(`/api/admin/albums/${hidden.id}/pages`, ownerToken, {
          action: "complete",
          pageId: presigned.pageId,
          key: presigned.key,
          filename: "hidden.jpg",
          contentType: "image/jpeg",
          revision: presigned.revision,
        })
      ).status,
    ).toBe(200);
    expect((await api(`/api/client/albums/${hidden.id}`, clientToken)).status).toBe(403);
    expect((await api(`/api/client/albums/${hidden.id}/pages/${presigned.pageId}/preview?w=240`, clientToken)).status).toBe(403);
    expect((await api(`/api/admin/albums/${hidden.id}/pages/${presigned.pageId}/preview?w=240`, ownerToken)).status).toBe(200);
    const pages = await db().collection("albumProjects").doc(hidden.id).collection("pages").get();
    await Promise.all(pages.docs.map((doc) => doc.ref.delete()));
    await db().collection("albumProjects").doc(hidden.id).delete();
  });

  it("keeps the stored original after a preview request", async () => {
    expect((await api(`/api/client/albums/${albumId}/pages/${pageId}/preview?w=640`, clientToken)).status).toBe(200);
    const stored = await db().collection("albumProjects").doc(albumId).collection("pages").doc(pageId).get();
    expect(stored.data()?.imageKey).toBe(pageKey);
    expect(stored.data()?.contentType).toBe("image/jpeg");
  });
});
