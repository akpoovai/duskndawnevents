import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  clearRestoreProject,
  exportAuthBackup,
  readRestoredAuthUser,
  restoreAuthBackup,
  restoreEmulatorReady,
  signInRestoredUser,
  RESTORE_FIRESTORE_HOST,
  RESTORE_PROJECT_ID,
} from "./auth-restore";
import { verifyFirestoreBackupKeys, type VerificationScope } from "./key-verify";
import { recordBackupRun } from "./monitoring";
import {
  getBackupVersion,
  getBucketObject,
  listMediaKeys,
  objectExists,
  putBucketObject,
  restoreObject,
  runR2Backup,
  sha256,
  successfulManifestExists as r2Successful,
  verifyBackup,
  type ObjectMetadata,
  type R2BackupRoots,
} from "./r2-simulate";
import {
  BackupInterruptedError,
  exportFirestoreSample,
  readManifest,
  runLocalBackup,
  successfulManifestExists,
  type BackupRoots,
} from "./simulate";

const DATE = "2026-12-19";
const PASSWORD = "test-only-password";

export type EndToEndRoots = BackupRoots & R2BackupRoots & {
  restoreBucket: string;
  monitorDir: string;
};

export type SampleIds = {
  ownerId: string;
  staffId: string;
  clientId: string;
  eventId: string;
  albumId: string;
  photoKey: string;
  videoKey: string;
  albumKey: string;
  pageKey: string;
  documentKey: string;
  finalKey: string;
  ownerEmail: string;
  staffEmail: string;
  clientEmail: string;
};

export type RecoveryManifest = {
  status: "success" | "failed" | "incomplete";
  documentsBackedUp: number;
  documentsRestored: number;
  authBackedUp: number;
  authRestored: number;
  mediaBackedUp: number;
  mediaRestored: number;
  missingObjects: string[];
  corruptedObjects: string[];
  functionalChecks: Array<{ name: string; ok: boolean }>;
  overallRecoveryStatus: "success" | "failed" | "incomplete";
};

export class EndToEndBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EndToEndBackupError";
  }
}

function ownerHeaders() {
  return { "content-type": "application/json", authorization: "Bearer owner" };
}

function encodeValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object") {
    const fields: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      fields[key] = encodeValue(nested);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function decodeValue(value: Record<string, unknown> | undefined): unknown {
  if (!value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("nullValue" in value) return null;
  if ("arrayValue" in value) {
    const values = (value.arrayValue as { values?: Array<Record<string, unknown>> }).values ?? [];
    return values.map(decodeValue);
  }
  if ("mapValue" in value) {
    const fields = (value.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([key, nested]) => [key, decodeValue(nested)]));
  }
  return null;
}

async function writeRestoreDoc(docPath: string, data: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) fields[key] = encodeValue(value);
  const response = await fetch(
    `http://${RESTORE_FIRESTORE_HOST}/v1/projects/${RESTORE_PROJECT_ID}/databases/(default)/documents/${docPath}`,
    { method: "PATCH", headers: ownerHeaders(), body: JSON.stringify({ fields }) },
  );
  if (!response.ok) throw new EndToEndBackupError("Restore project rejected a Firestore document.");
}

export async function readRestoreDoc(docPath: string) {
  const response = await fetch(
    `http://${RESTORE_FIRESTORE_HOST}/v1/projects/${RESTORE_PROJECT_ID}/databases/(default)/documents/${docPath}`,
    { headers: { authorization: "Bearer owner" } },
  );
  if (!response.ok) return null;
  const body = (await response.json()) as { fields?: Record<string, Record<string, unknown>> };
  return Object.fromEntries(Object.entries(body.fields ?? {}).map(([key, value]) => [key, decodeValue(value)]));
}

async function deleteRestoreDoc(docPath: string) {
  await fetch(
    `http://${RESTORE_FIRESTORE_HOST}/v1/projects/${RESTORE_PROJECT_ID}/databases/(default)/documents/${docPath}`,
    { method: "DELETE", headers: { authorization: "Bearer owner" } },
  ).catch(() => undefined);
}

export function documentPaths(sample: SampleIds) {
  return [
    `users/${sample.ownerId}`,
    `users/${sample.staffId}`,
    `users/${sample.clientId}`,
    `clients/${sample.clientId}`,
    `events/${sample.eventId}`,
    `albumProjects/${sample.albumId}`,
  ];
}

export function verificationScope(sample: SampleIds): VerificationScope {
  return {
    eventIds: [sample.eventId],
    clientIds: [sample.clientId],
    albumProjectIds: [sample.albumId],
  };
}

export async function createCombinedBackup(
  roots: EndToEndRoots,
  sample: SampleIds,
  options?: { interrupt?: boolean; resume?: boolean },
) {
  const startedAt = new Date().toISOString();
  if (!(await restoreEmulatorReady())) {
    throw new EndToEndBackupError("The isolated restore emulators are not reachable.");
  }

  try {
    const local = await runLocalBackup(roots, {
      date: DATE,
      documentPaths: documentPaths(sample),
      authUids: [sample.ownerId, sample.staffId, sample.clientId],
      interruptAfterObjects: options?.interrupt ? 2 : undefined,
      resume: options?.resume,
    });
    const auth = await exportAuthBackup([sample.ownerId, sample.staffId, sample.clientId], roots.backupDir);
    const r2 = await runR2Backup(roots, {
      date: DATE,
      interruptAfterObjects: options?.interrupt ? 2 : undefined,
      resume: options?.resume,
    });
    const completedAt = new Date().toISOString();
    await recordBackupRun(roots.monitorDir, {
      kind: "daily",
      date: DATE,
      startedAt,
      completedAt,
      components: { firestore: "success", auth: "success", r2: "success", manifest: "success", cleanup: "skipped" },
      counts: {
        firestoreDocuments: local.firestore.documentCount,
        authUsers: auth.userCount,
        r2Objects: r2.objectCount,
      },
    });
    return { local, auth, r2, date: DATE };
  } catch (error) {
    const completedAt = new Date().toISOString();
    await recordBackupRun(roots.monitorDir, {
      kind: "daily",
      date: DATE,
      startedAt,
      completedAt,
      components: { firestore: "success", auth: "success", r2: "failed", manifest: "failed", cleanup: "skipped" },
      counts: { firestoreDocuments: 0, authUsers: 0, r2Objects: 0 },
      error: error instanceof BackupInterruptedError ? "Backup is incomplete." : "Backup failed.",
      incomplete: error instanceof BackupInterruptedError || (error instanceof Error && error.name === "R2BackupInterruptedError"),
    });
    throw error;
  }
}

export async function verifyCombinedBackup(roots: EndToEndRoots, sample: SampleIds) {
  const localOk = await successfulManifestExists(roots.backupDir, DATE);
  const r2Ok = await r2Successful(roots.backupBucket, DATE);
  const local = localOk ? await readManifest(roots.backupDir, DATE) : null;
  const keys = await verifyFirestoreBackupKeys({
    scope: verificationScope(sample),
    liveBucket: roots.liveBucket,
    backupBucket: roots.backupBucket,
  });
  const r2 = r2Ok ? await verifyBackup(roots.backupBucket, DATE) : { ok: false, missing: ["manifest"], corrupted: [] };
  const missingObjects = [...keys.missingObjects.map((item) => item.key), ...r2.missing];
  const corruptedObjects = [...keys.corruptedObjects.map((item) => item.key), ...r2.corrupted];
  const ok = Boolean(localOk && r2Ok && local?.status === "success" && keys.status === "success" && r2.ok && missingObjects.length === 0 && corruptedObjects.length === 0);
  return {
    ok,
    local,
    keys,
    r2,
    missingObjects: [...new Set(missingObjects)],
    corruptedObjects: [...new Set(corruptedObjects)],
  };
}

export async function restoreCombinedBackup(roots: EndToEndRoots, sample: SampleIds) {
  const verified = await verifyCombinedBackup(roots, sample);
  if (!verified.ok || !verified.local) {
    throw new EndToEndBackupError("Refusing to restore an incomplete or unverified backup.");
  }

  await restoreAuthBackup(roots.backupDir);
  const exported = JSON.parse(
    await readFile(path.join(roots.backupDir, "firestore", "daily", DATE, "export.json"), "utf8"),
  ) as { documents: Array<{ path: string; data: Record<string, unknown> }> };

  for (const doc of exported.documents) {
    await writeRestoreDoc(doc.path, doc.data);
  }

  const mediaKeys = await listMediaKeys(roots.backupBucket);
  for (const key of mediaKeys) {
    await restoreObject(roots.backupBucket, roots.restoreBucket, key);
  }

  return {
    documentsRestored: exported.documents.length,
    authRestored: 3,
    mediaRestored: mediaKeys.length,
  };
}

export async function runFunctionalChecks(roots: EndToEndRoots, sample: SampleIds) {
  const ownerLogin = await signInRestoredUser(sample.ownerEmail, PASSWORD);
  const staffLogin = await signInRestoredUser(sample.staffEmail, PASSWORD);
  const clientLogin = await signInRestoredUser(sample.clientEmail, PASSWORD);
  const owner = await readRestoreDoc(`users/${sample.ownerId}`);
  const staff = await readRestoreDoc(`users/${sample.staffId}`);
  const client = await readRestoreDoc(`users/${sample.clientId}`);
  const member = await readRestoreDoc(`events/${sample.eventId}/members/${sample.staffId}`);
  const asset = await readRestoreDoc(`events/${sample.eventId}/assets/photo`);
  const selection = await readRestoreDoc(`events/${sample.eventId}/selections/photo`);
  const album = await readRestoreDoc(`events/${sample.eventId}/albums/primary`);
  const finalPhoto = await readRestoreDoc(`events/${sample.eventId}/finalPhotographs/photo`);
  const document = await readRestoreDoc(`clients/${sample.clientId}/documents/agreement`);
  const payment = await readRestoreDoc(`events/${sample.eventId}/payments/paid`);
  const photo = await objectExists(roots.restoreBucket, sample.photoKey) ? await getBucketObject(roots.restoreBucket, sample.photoKey) : null;
  const finalObject = await objectExists(roots.restoreBucket, sample.finalKey) ? await getBucketObject(roots.restoreBucket, sample.finalKey) : null;
  const clientDocument = await objectExists(roots.restoreBucket, sample.documentKey) ? await getBucketObject(roots.restoreBucket, sample.documentKey) : null;

  return [
    { name: "Owner can log in", ok: ownerLogin.ok && ownerLogin.uid === sample.ownerId && owner?.role === "owner" },
    { name: "Staff permissions are preserved", ok: staffLogin.ok && staff?.role === "staff" && member?.role === "editor" },
    { name: "Client can log in", ok: clientLogin.ok && clientLogin.uid === sample.clientId && client?.role === "client" },
    { name: "Client galleries display photographs", ok: asset?.key === sample.photoKey && Boolean(photo) },
    { name: "Album selections and approvals are preserved", ok: selection?.clientId === sample.clientId && album?.status === "approved" },
    { name: "Final photographs are available", ok: finalPhoto?.storageKey === sample.finalKey && Boolean(finalObject) },
    { name: "Client documents are accessible", ok: document?.key === sample.documentKey && Boolean(clientDocument) },
    { name: "Payment records remain intact", ok: payment?.amount === 25000 && payment?.clientId === sample.clientId },
  ];
}

export async function writeRecoveryManifest(roots: EndToEndRoots, manifest: RecoveryManifest) {
  const file = path.join(roots.workDir, "recovery-manifest.json");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return file;
}

export async function clearRestoreEnvironment(sample: SampleIds) {
  await clearRestoreProject([sample.ownerId, sample.staffId, sample.clientId]);
  for (const docPath of [
    ...documentPaths(sample),
    `events/${sample.eventId}/assets/photo`,
    `events/${sample.eventId}/assets/video`,
    `events/${sample.eventId}/selections/photo`,
    `events/${sample.eventId}/albums/primary`,
    `events/${sample.eventId}/albumRevisions/rev1`,
    `events/${sample.eventId}/finalPhotographs/photo`,
    `events/${sample.eventId}/payments/paid`,
    `events/${sample.eventId}/members/${sample.staffId}`,
    `albumProjects/${sample.albumId}/pages/page-1`,
    `clients/${sample.clientId}/documents/agreement`,
  ]) {
    await deleteRestoreDoc(docPath);
  }
}

export async function restoredAuthPresent(uid: string) {
  try {
    await readRestoredAuthUser(uid);
    return true;
  } catch {
    return false;
  }
}

export { DATE, PASSWORD, getBackupVersion, getBucketObject, sha256 };
export type { ObjectMetadata };
