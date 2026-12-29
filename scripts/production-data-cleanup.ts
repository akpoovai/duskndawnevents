/**
 * Production cleanup — runs only with DUSK_PRODUCTION_CLEANUP=1.
 * Uses the same event/client deletion paths as the admin studio.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { adminDb } from "../app/lib/firebase-admin";
import { deleteOwnedEventData } from "../app/lib/studio/event-deletion";
import { bulkDeleteDocumentRefs, deleteCollectionByListing } from "../app/lib/studio/firestore-bulk-delete";
import { removeExclusiveClientLoginAfterLastGallery } from "../app/lib/studio/gallery-permanent-delete";
import { getR2BucketName, r2Client } from "../app/lib/r2";

const ROOT = resolve(import.meta.dirname, "..");
const CLIENT_ID = "TSFRs6wjHUS0L66kzqut5qT8FLC2";
const EVENT_ID = "b4431f66-2f49-4706-b261-298bf8d0a7c5";
const ENQUIRY_ID = "c4b3cd5fadfb80d7f730f5334518bf3c";
const JOB_IDS = [
  "20209ad8-3e57-43c0-9a5c-9e6fcf67069c",
  "5bf721a0-3786-4044-a873-5c23b5de1cc7",
];
const R2_TEMP_KEYS = [
  "site-covers/package-wedding-photography/upload-1798287181647.jpg",
  "site-covers/portfolio-wedding/upload-1798287301713.jpg",
];

function loadEnvLocal() {
  const path = resolve(ROOT, ".env.local");
  const text = readFileSync(path, "utf8");
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    val = val.replace(/\\n/g, "\n");
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

function assertCleanupSafe() {
  if (process.env.DUSK_PRODUCTION_CLEANUP !== "1") {
    throw new Error("Set DUSK_PRODUCTION_CLEANUP=1 to run production cleanup.");
  }
  if ((process.env.FIRESTORE_EMULATOR_HOST ?? "").trim() || (process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "").trim()) {
    throw new Error("Refusing: emulator hosts are set.");
  }
  if ((process.env.FIREBASE_PROJECT_ID ?? "").trim() === "dusk-dawn-test") {
    throw new Error("Refusing: test project.");
  }
}

async function deleteEntireCollection(name: string) {
  const snap = await adminDb.collection(name).get();
  await bulkDeleteDocumentRefs(snap.docs.map((doc) => doc.ref));
  return snap.size;
}

async function deleteGalleryDeletionJob(jobId: string) {
  const jobRef = adminDb.collection("galleryDeletionJobs").doc(jobId);
  await deleteCollectionByListing(jobRef.collection("keyBatches"));
  await deleteCollectionByListing(jobRef.collection("plan"));
  await jobRef.delete();
}

async function deleteEnquiryAndGuards(enquiryId: string) {
  const enq = await adminDb.collection("enquiries").doc(enquiryId).get();
  const email = enq.exists ? String(enq.data()?.email ?? "") : "";
  await adminDb.collection("enquiries").doc(enquiryId).delete().catch(() => undefined);
  if (email) {
    const emailHash = createHash("sha256").update(`email:${email}`).digest("hex");
    await adminDb.collection("enquiryGuards").doc(`e_${emailHash.slice(0, 40)}`).delete().catch(() => undefined);
  }
  const guards = await adminDb.collection("enquiryGuards").get();
  let removed = 0;
  for (const doc of guards.docs) {
    await doc.ref.delete();
    removed += 1;
  }
  return { enquiryRemoved: enq.exists, guardsRemoved: removed };
}

async function deleteR2Key(key: string) {
  try {
    await r2Client.send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    return "deleted";
  } catch {
    return "missing";
  }
}

async function main() {
  loadEnvLocal();
  assertCleanupSafe();
  const report: string[] = [];
  const log = (line: string) => {
    report.push(line);
    console.log(line);
  };

  log(`Cleanup started ${new Date().toISOString()}`);

  for (const jobId of JOB_IDS) {
    await deleteGalleryDeletionJob(jobId);
    log(`Removed galleryDeletionJobs/${jobId}`);
  }

  const adminNotices = await deleteEntireCollection("adminNotifications");
  log(`Removed adminNotifications: ${adminNotices}`);

  const activity = await deleteEntireCollection("activityLogs");
  log(`Removed activityLogs: ${activity}`);

  const dispatches = await deleteEntireCollection("notificationDispatches");
  log(`Removed notificationDispatches: ${dispatches}`);

  const dispatchLogs = await deleteEntireCollection("notificationDispatchLogs");
  log(`Removed notificationDispatchLogs: ${dispatchLogs}`);

  await deleteOwnedEventData(EVENT_ID);
  log(`Removed event ${EVENT_ID} (Firestore + R2 via deleteOwnedEventData)`);

  await removeExclusiveClientLoginAfterLastGallery(CLIENT_ID);
  log(`Removed client portal login ${CLIENT_ID}`);

  const enquiryResult = await deleteEnquiryAndGuards(ENQUIRY_ID);
  log(`Enquiry cleanup: ${JSON.stringify(enquiryResult)}`);

  for (const key of R2_TEMP_KEYS) {
    const status = await deleteR2Key(key);
    log(`R2 ${key}: ${status}`);
  }

  const completionPath = resolve(ROOT, "PRODUCTION_DATA_CLEANUP_COMPLETE.md");
  const body = `# Production cleanup complete\n\n${report.map((l) => `- ${l}`).join("\n")}\n\nRe-audit:\n\n\`\`\`bash\nDUSK_PRODUCTION_AUDIT=1 node scripts/production-data-audit.mjs\n\`\`\`\n`;
  writeFileSync(completionPath, body, "utf8");
  log(`Wrote ${completionPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});