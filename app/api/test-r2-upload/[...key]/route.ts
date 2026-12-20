import { adminDb } from "../../../lib/firebase-admin";
import { assertServerEmulator, firebaseRuntimeMode } from "../../../lib/firebase-server-guard";
import { hasDisabledObject, noteDisabledObject, readDisabledObject, r2IsDisabled } from "../../../lib/r2";

const KEY_PATTERN = /^events\/[A-Za-z0-9_-]{1,128}\/originals\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i;

function unavailable() {
  return new Response("Not found.", { status: 404 });
}

function isolatedMockReady() {
  if (firebaseRuntimeMode() !== "emulator") return false;
  assertServerEmulator();
  return r2IsDisabled();
}

function objectKey(parts: string[]) {
  const key = parts.join("/");
  return KEY_PATTERN.test(key) ? key : "";
}

async function uploadingAsset(key: string) {
  const match = /^events\/([^/]+)\/originals\/([^/.]+)\./.exec(key);
  if (!match) return null;
  const snapshot = await adminDb.collection("events").doc(match[1]).collection("assets").doc(match[2]).get();
  if (!snapshot.exists || snapshot.data()?.key !== key || snapshot.data()?.status !== "uploading") return null;
  return snapshot;
}

export async function PUT(request: Request, context: { params: Promise<{ key: string[] }> }) {
  if (!isolatedMockReady()) return unavailable();
  const key = objectKey((await context.params).key);
  if (!key) return new Response("Upload was not found.", { status: 404 });
  if (!(await uploadingAsset(key))) return new Response("This upload can no longer continue.", { status: 409 });

  const body = Buffer.from(await request.arrayBuffer());
  if (body.length < 1) return new Response("A valid file size is required.", { status: 400 });
  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const existing = readDisabledObject(key);
  noteDisabledObject(key, {
    size: body.length,
    contentType: contentType || existing?.contentType || "application/octet-stream",
    mode: existing?.mode === "fail" ? "fail" : "ok",
  });
  return new Response(null, { status: 200, headers: { ETag: '"mock-r2"' } });
}

export async function HEAD(_request: Request, context: { params: Promise<{ key: string[] }> }) {
  if (!isolatedMockReady()) return unavailable();
  const key = objectKey((await context.params).key);
  if (!key || !hasDisabledObject(key)) return unavailable();
  return new Response(null, { status: 200 });
}
