import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import {
  getBucketObject,
  listMediaKeys,
  objectExists,
  restoreObject,
  type ObjectMetadata,
  type StoredObject,
} from "./r2-simulate";

const KEY_PATTERN = /^(events|clients|album-projects)\//;

export type KeyReference = {
  path: string;
  field: string;
  key: string;
  kind:
    | "event-asset"
    | "final-photograph"
    | "album-proof"
    | "album-revision"
    | "album-page"
    | "client-document"
    | "profile-photograph"
    | "payment-receipt"
    | "replaced-photograph";
};

export type VerificationManifest = {
  status: "success" | "failed";
  totalReferences: number;
  matchedObjects: number;
  missingObjects: Array<{ path: string; field: string; key: string }>;
  unreferencedObjects: string[];
  corruptedObjects: Array<{ key: string; reason: string }>;
  references: KeyReference[];
};

export type VerificationScope = {
  eventIds: string[];
  clientIds: string[];
  albumProjectIds: string[];
};

export class KeyVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyVerificationError";
  }
}

export function assertKeyVerificationIsolation() {
  if (process.env.FIREBASE_PROJECT_ID !== "dusk-dawn-test" || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "dusk-dawn-test") {
    throw new KeyVerificationError("Refusing key verification: the test project id is not dusk-dawn-test.");
  }
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") {
    throw new KeyVerificationError("Refusing key verification: Firebase is not pointed at the local emulators.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
    throw new KeyVerificationError("Refusing key verification: live credentials are present.");
  }
  if (process.env.R2_BUCKET_NAME !== "dusk-dawn-test-disabled" || process.env.R2_ENDPOINT !== "http://127.0.0.1:0") {
    throw new KeyVerificationError("Refusing key verification: R2 is not mocked local storage.");
  }
  if (process.env.PORT === "3000") {
    throw new KeyVerificationError("Refusing key verification: port 3000 must not be used.");
  }
}

function isolatedDb(): Firestore {
  assertKeyVerificationIsolation();
  const app = createAdminApp();
  if (app.options.projectId !== "dusk-dawn-test") {
    throw new KeyVerificationError("Refusing key verification: Firebase Admin is not using dusk-dawn-test.");
  }
  return getFirestore(app);
}

function storedKey(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function addReference(references: KeyReference[], pathName: string, field: string, value: unknown, kind: KeyReference["kind"]) {
  const key = storedKey(value);
  if (!key) return;
  references.push({ path: pathName, field, key, kind });
}

export async function collectKeyReferences(scope: VerificationScope) {
  const db = isolatedDb();
  const references: KeyReference[] = [];

  for (const eventId of scope.eventIds) {
    const eventRef = db.collection("events").doc(eventId);
    const assets = await eventRef.collection("assets").get();
    for (const doc of assets.docs) {
      addReference(references, doc.ref.path, "key", doc.data().key, "event-asset");
      addReference(references, doc.ref.path, "previousStorageKey", doc.data().previousStorageKey, "replaced-photograph");
    }

    const finals = await eventRef.collection("finalPhotographs").get();
    for (const doc of finals.docs) {
      addReference(references, doc.ref.path, "storageKey", doc.data().storageKey, "final-photograph");
    }

    const albums = await eventRef.collection("albums").get();
    for (const doc of albums.docs) {
      addReference(references, doc.ref.path, "designKey", doc.data().designKey, "album-proof");
    }

    const revisions = await eventRef.collection("albumRevisions").get();
    for (const doc of revisions.docs) {
      addReference(references, doc.ref.path, "key", doc.data().key, "album-revision");
    }

    const payments = await eventRef.collection("payments").get();
    for (const doc of payments.docs) {
      addReference(references, doc.ref.path, "receiptKey", doc.data().receiptKey, "payment-receipt");
    }
  }

  for (const clientId of scope.clientIds) {
    const payments = await db.collectionGroup("payments").where("clientId", "==", clientId).get();
    for (const doc of payments.docs) {
      addReference(references, doc.ref.path, "receiptKey", doc.data().receiptKey, "payment-receipt");
    }
  }

  for (const albumProjectId of scope.albumProjectIds) {
    const pages = await db.collection("albumProjects").doc(albumProjectId).collection("pages").get();
    for (const doc of pages.docs) {
      addReference(references, doc.ref.path, "imageKey", doc.data().imageKey, "album-page");
    }
  }

  for (const clientId of scope.clientIds) {
    const client = await db.collection("clients").doc(clientId).get();
    if (client.exists) {
      addReference(references, client.ref.path, "profilePhotoKey", client.data()?.profilePhotoKey, "profile-photograph");
    }
    const documents = await db.collection("clients").doc(clientId).collection("documents").get();
    for (const doc of documents.docs) {
      addReference(references, doc.ref.path, "key", doc.data().key, "client-document");
    }
  }

  const unique = new Map<string, KeyReference>();
  for (const reference of references) {
    unique.set(`${reference.path}:${reference.field}:${reference.key}`, reference);
  }
  return [...unique.values()].sort((left, right) => `${left.path}:${left.field}`.localeCompare(`${right.path}:${right.field}`));
}

function metadataEqual(left: ObjectMetadata, right: ObjectMetadata) {
  return left.contentType === right.contentType
    && left.cacheControl === right.cacheControl
    && left.originalFilename === right.originalFilename;
}

async function compareObjects(liveBucket: string, backupBucket: string, key: string) {
  const backup = await getBucketObject(backupBucket, key);
  if (!(await objectExists(liveBucket, key))) {
    return { backup, corrupted: "" };
  }
  const live = await getBucketObject(liveBucket, key);
  if (backup.size !== live.size || backup.sha256 !== live.sha256) {
    return { backup, corrupted: "size-or-hash-mismatch" };
  }
  if (!metadataEqual(backup.metadata, live.metadata)) {
    return { backup, corrupted: "metadata-mismatch" };
  }
  return { backup, corrupted: "" };
}

export async function verifyFirestoreBackupKeys(input: {
  scope: VerificationScope;
  liveBucket: string;
  backupBucket: string;
  manifestFile?: string;
}) {
  assertKeyVerificationIsolation();
  const references = await collectKeyReferences(input.scope);
  const missingObjects: VerificationManifest["missingObjects"] = [];
  const corruptedObjects: VerificationManifest["corruptedObjects"] = [];
  const matchedKeys = new Set<string>();
  const referencedKeys = new Set(references.map((reference) => reference.key));

  for (const reference of references) {
    if (!KEY_PATTERN.test(reference.key)) {
      missingObjects.push({ path: reference.path, field: reference.field, key: reference.key });
      continue;
    }
    if (!(await objectExists(input.backupBucket, reference.key))) {
      missingObjects.push({ path: reference.path, field: reference.field, key: reference.key });
      continue;
    }
    const comparison = await compareObjects(input.liveBucket, input.backupBucket, reference.key);
    if (comparison.corrupted) {
      if (!corruptedObjects.some((item) => item.key === reference.key)) {
        corruptedObjects.push({ key: reference.key, reason: comparison.corrupted });
      }
      continue;
    }
    matchedKeys.add(reference.key);
  }

  const backupKeys = await listMediaKeys(input.backupBucket);
  const unreferencedObjects = backupKeys.filter((key) => !referencedKeys.has(key)).sort();
  const manifest: VerificationManifest = {
    status: missingObjects.length === 0 && corruptedObjects.length === 0 ? "success" : "failed",
    totalReferences: references.length,
    matchedObjects: matchedKeys.size,
    missingObjects,
    unreferencedObjects,
    corruptedObjects,
    references,
  };

  if (input.manifestFile) {
    await mkdir(path.dirname(input.manifestFile), { recursive: true });
    await writeFile(input.manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return manifest;
}

export async function restoreReferencedObjects(backupBucket: string, restoreBucket: string, keys: string[]) {
  assertKeyVerificationIsolation();
  const restored: StoredObject[] = [];
  for (const key of keys) {
    restored.push(await restoreObject(backupBucket, restoreBucket, key));
  }
  return restored;
}

export async function readRestoredObject(restoreBucket: string, key: string) {
  return getBucketObject(restoreBucket, key);
}

export async function firestoreReferenceStillValid(pathName: string, field: string, key: string) {
  const snapshot = await isolatedDb().doc(pathName).get();
  return snapshot.exists && storedKey(snapshot.data()?.[field]) === key;
}
