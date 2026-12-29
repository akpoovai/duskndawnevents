/**
 * Removes all website enquiries and studio client accounts (Firestore, Auth, R2 objects).
 * Staff/owner accounts in `users` are kept.
 *
 * Usage: CONFIRM=CLEAR_STUDIO_DATA node scripts/clear-enquiries-and-clients.mjs
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectsCommand, S3Client } from "@aws-sdk/client-s3";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

if (process.env.CONFIRM !== "CLEAR_STUDIO_DATA") {
  console.error("Refusing to run. Set CONFIRM=CLEAR_STUDIO_DATA to proceed.");
  process.exit(1);
}

if (process.env.DUSK_FIREBASE_MODE === "emulator" || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error("Refusing to run while Firebase emulators are active.");
  process.exit(1);
}

const envPath = path.join(process.cwd(), ".env.local");
const env = parseEnv(await readFile(envPath, "utf8").catch(() => ""));
const projectId = required(env, "FIREBASE_PROJECT_ID");

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId,
      clientEmail: required(env, "FIREBASE_CLIENT_EMAIL"),
      privateKey: required(env, "FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}

const db = getFirestore();
const auth = getAuth();
const r2 = buildR2(env);

const stats = {
  enquiries: 0,
  enquiryGuards: 0,
  clientRecords: 0,
  clients: 0,
  events: 0,
  authUsers: 0,
  r2Keys: 0,
  usersDocs: 0,
};

console.log(`Project: ${projectId}`);
console.log("Counting records…");

const [enquiriesSnap, guardsSnap, recordsSnap, clientsSnap, eventsSnap] = await Promise.all([
  db.collection("enquiries").get(),
  db.collection("enquiryGuards").get(),
  db.collection("clientRecords").get(),
  db.collection("clients").get(),
  db.collection("events").get(),
]);

console.log({
  enquiries: enquiriesSnap.size,
  enquiryGuards: guardsSnap.size,
  clientRecords: recordsSnap.size,
  clients: clientsSnap.size,
  events: eventsSnap.size,
});

const clientIds = new Set(clientsSnap.docs.map((doc) => doc.id));
for (const doc of eventsSnap.docs) {
  const clientId = String(doc.data().clientId ?? "");
  if (clientId) clientIds.add(clientId);
}

console.log(`Deleting data for ${clientIds.size} client id(s)…`);

for (const clientId of clientIds) {
  const clientEvents = eventsSnap.docs.filter((doc) => String(doc.data().clientId ?? "") === clientId);
  for (const eventDoc of clientEvents) {
    const keys = await collectEventKeys(eventDoc.ref, eventDoc.id);
    await deleteR2Keys(keys);
    await db.recursiveDelete(eventDoc.ref);
    stats.events += 1;
  }

  const projects = await db.collection("albumProjects").where("clientId", "==", clientId).get();
  for (const project of projects.docs) {
    const pages = await project.ref.collection("pages").get();
    const keys = pages.docs.map((p) => storedKey(p.data().imageKey)).filter(Boolean);
    await deleteR2Keys(keys);
    await db.recursiveDelete(project.ref);
  }

  const uploads = await db.collection("uploadAssets").where("clientId", "==", clientId).get();
  if (!uploads.empty) await deleteDocs(uploads.docs.map((d) => d.ref));

  const clientRef = db.collection("clients").doc(clientId);
  const clientSnap = await clientRef.get();
  if (clientSnap.exists) {
    const profileKey = storedKey(clientSnap.data()?.profilePhotoKey);
    await deleteR2Keys(profileKey ? [profileKey] : []);
    const docs = await clientRef.collection("documents").get();
    const docKeys = docs.docs.map((d) => storedKey(d.data().key)).filter(Boolean);
    await deleteR2Keys(docKeys);
    await db.recursiveDelete(clientRef);
    stats.clients += 1;
  }

  const userSnap = await db.collection("users").doc(clientId).get();
  if (userSnap.exists && String(userSnap.data()?.role ?? "") === "client") {
    await db.collection("users").doc(clientId).delete();
    stats.usersDocs += 1;
  }

  try {
    await auth.deleteUser(clientId);
    stats.authUsers += 1;
  } catch (error) {
    if (error?.code !== "auth/user-not-found") throw error;
  }
}

// Orphan events (no client or already removed)
const remainingEvents = await db.collection("events").get();
for (const eventDoc of remainingEvents.docs) {
  const keys = await collectEventKeys(eventDoc.ref, eventDoc.id);
  await deleteR2Keys(keys);
  await db.recursiveDelete(eventDoc.ref);
  stats.events += 1;
}

await deleteDocs(enquiriesSnap.docs.map((d) => d.ref));
stats.enquiries = enquiriesSnap.size;

await deleteDocs(guardsSnap.docs.map((d) => d.ref));
stats.enquiryGuards = guardsSnap.size;

await deleteDocs(recordsSnap.docs.map((d) => d.ref));
stats.clientRecords = recordsSnap.size;

// Remaining client-role auth users without a clients doc
const usersSnap = await db.collection("users").where("role", "==", "client").get();
for (const userDoc of usersSnap.docs) {
  await db.collection("users").doc(userDoc.id).delete();
  stats.usersDocs += 1;
  try {
    await auth.deleteUser(userDoc.id);
    stats.authUsers += 1;
  } catch (error) {
    if (error?.code !== "auth/user-not-found") throw error;
  }
}

console.log("Done.", stats);

function storedKey(value) {
  return typeof value === "string" ? value.trim() : "";
}

async function collectEventKeys(eventRef, eventId) {
  const keys = new Set();
  const assets = await eventRef.collection("assets").get();
  for (const doc of assets.docs) {
    const key = storedKey(doc.data().key);
    if (key) keys.add(key);
  }
  const finals = await eventRef.collection("finalPhotographs").get();
  for (const doc of finals.docs) {
    const key = storedKey(doc.data().key);
    if (key) keys.add(key);
  }
  const uploads = await db.collection("uploadAssets").where("eventId", "==", eventId).get();
  for (const doc of uploads.docs) {
    const key = storedKey(doc.data().key);
    if (key) keys.add(key);
    await doc.ref.delete();
  }
  const jobs = await db.collection("downloadJobs").where("eventId", "==", eventId).get();
  await deleteDocs(jobs.docs.map((d) => d.ref));
  return [...keys];
}

async function deleteDocs(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
    await batch.commit();
  }
}

async function deleteR2Keys(keys) {
  if (!r2 || !keys.length) return;
  const unique = [...new Set(keys.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 1000) {
    const chunk = unique.slice(i, i + 1000);
    await r2.client.send(
      new DeleteObjectsCommand({
        Bucket: r2.bucket,
        Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    stats.r2Keys += chunk.length;
  }
}

function buildR2(source) {
  const accountId = source.R2_ACCOUNT_ID?.trim();
  const accessKeyId = source.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = source.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = source.R2_BUCKET_NAME?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    console.warn("R2 credentials missing — Firestore/Auth will still be cleared; objects may remain in R2.");
    return null;
  }
  return {
    bucket,
    client: new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

function required(source, key) {
  const value = source[key]?.trim() ?? "";
  if (!value) {
    console.error(`Missing ${key} in .env.local`);
    process.exit(1);
  }
  return value;
}

function parseEnv(source) {
  const out = {};
  for (const line of source.split("\n")) {
    if (!line || line.trim().startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index < 0) continue;
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[line.slice(0, index).trim()] = value;
  }
  return out;
}