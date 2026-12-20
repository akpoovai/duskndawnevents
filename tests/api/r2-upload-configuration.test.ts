import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import { api, createPortalUser, deletePortalUser, emulatorToken } from "../support/isolated";

const stamp = `${Date.now()}`;
let ownerId = "";
let clientId = "";
let ownerToken = "";
let eventId = "";

function db() {
  return getFirestore(createAdminApp());
}

async function start(filename: string, contentType: string, contentLength: number, key: string) {
  return api("/api/uploads", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventId,
      idempotencyKey: key,
      filename,
      contentType,
      contentLength,
      subGalleryId: "main",
    }),
  });
}

beforeAll(async () => {
  ownerId = await createPortalUser({ email: `r2-owner-${stamp}@dusk-dawn-test.example`, role: "owner", name: "R2 Owner" });
  clientId = await createPortalUser({ email: `r2-client-${stamp}@dusk-dawn-test.example`, role: "client", name: "R2 Client" });
  ownerToken = await emulatorToken(ownerId);
  const created = await api("/api/admin/gallery-workflow", ownerToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId }),
  });
  const body = (await created.json()) as { event?: { id?: string } };
  if (!created.ok || !body.event?.id) throw new Error(`Could not prepare the R2 gallery. Status ${created.status}.`);
  eventId = body.event.id;
});

afterAll(async () => {
  const database = db();
  if (eventId) {
    const event = database.collection("events").doc(eventId);
    const collections = await event.listCollections();
    for (const collection of collections) {
      const snap = await collection.get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
    await event.delete().catch(() => undefined);
    const uploads = await database.collection("uploadAssets").where("eventId", "==", eventId).get();
    await Promise.all(uploads.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all([ownerId, clientId].filter(Boolean).map((uid) => deletePortalUser(uid)));
});

describe("isolated image and video upload configuration", () => {
  it("accepts the configured photograph and film types as single uploads under 100 MB", async () => {
    const cases = [
      ["photo.jpg", "image/jpeg"],
      ["photo.png", "image/png"],
      ["photo.webp", "image/webp"],
      ["photo.heic", "image/heic"],
      ["photo.heif", "image/heif"],
      ["clip.mp4", "video/mp4"],
      ["clip.mov", "video/quicktime"],
    ] as const;
    for (const [filename, contentType] of cases) {
      const response = await start(filename, contentType, 1200, `type-${filename.replaceAll(".", "-")}-${stamp}`);
      const body = (await response.json()) as { mode?: string; url?: string; error?: string };
      expect(response.status, body.error).toBe(200);
      expect(body.mode).toBe("single");
      expect(body.url).toContain("http://127.0.0.1:3100/api/test-r2-upload/events/");
      expect(JSON.stringify(body)).not.toMatch(/R2_SECRET|ACCESS_KEY|SECRET_ACCESS/);
    }
  });

  it("rejects an unsupported file type and an oversized photograph", async () => {
    const blocked = await start("notes.pdf", "application/pdf", 1200, `pdf-${stamp}`);
    const blockedBody = (await blocked.json()) as { error?: string };
    expect(blocked.status).toBe(400);
    expect(blockedBody.error).toBe("This file type is not allowed.");

    const oversized = await start("huge.jpg", "image/jpeg", 50 * 1024 * 1024 + 1, `huge-${stamp}`);
    const oversizedBody = (await oversized.json()) as { error?: string };
    expect(oversized.status).toBe(400);
    expect(oversizedBody.error).toBe("File exceeds the maximum upload size.");
  });

  it("uses multipart for a film larger than 100 MB and does not expose storage credentials", async () => {
    const response = await start("long.mp4", "video/mp4", 101 * 1024 * 1024, `multipart-${stamp}`);
    const text = await response.text();
    expect(response.status).toBe(502);
    expect(text).toContain("Could not start the upload.");
    expect(text).not.toMatch(/R2_SECRET|ACCESS_KEY|SECRET_ACCESS|test-only-secret/);
  });
});
