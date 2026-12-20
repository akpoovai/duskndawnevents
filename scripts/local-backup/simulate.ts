import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { getFirestore, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";

const KEY_PATTERN = /^(events|clients|album-projects)\//;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type BackupStatus = "incomplete" | "success" | "failed";

export type FirestoreExportDoc = {
  path: string;
  id: string;
  data: Record<string, unknown>;
};

export type AuthExportUser = {
  uid: string;
  email: string;
  displayName: string;
  disabled: boolean;
  role: string;
  status: string;
};

export type ObjectRecord = {
  key: string;
  size: number;
  sha256: string;
};

export type BackupManifest = {
  status: BackupStatus;
  date: string;
  firestore: {
    documentCount: number;
    collections: Record<string, number>;
  };
  auth: {
    userCount: number;
    roles: Record<string, number>;
  };
  r2: {
    objectCount: number;
    objects: ObjectRecord[];
  };
  components: {
    firestore: boolean;
    auth: boolean;
    r2: boolean;
    manifest: boolean;
  };
};

export type BackupRoots = {
  workDir: string;
  liveDir: string;
  backupDir: string;
  restoreDir: string;
};

export class BackupInterruptedError extends Error {
  constructor(message = "Backup was interrupted.") {
    super(message);
    this.name = "BackupInterruptedError";
  }
}

export function assertLocalBackupIsolation() {
  if (process.env.FIREBASE_PROJECT_ID !== "dusk-dawn-test" || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "dusk-dawn-test") {
    throw new Error("Refusing backup simulation: the test project id is not dusk-dawn-test.");
  }
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") {
    throw new Error("Refusing backup simulation: Firebase is not pointed at the local emulators.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
    throw new Error("Refusing backup simulation: live credentials are present.");
  }
  if (process.env.PORT === "3000") {
    throw new Error("Refusing backup simulation: port 3000 must not be used.");
  }
}

function isolatedDb(): Firestore {
  assertLocalBackupIsolation();
  const app = createAdminApp();
  if (app.options.projectId !== "dusk-dawn-test") {
    throw new Error("Refusing backup simulation: Firebase Admin is not using dusk-dawn-test.");
  }
  return getFirestore(app);
}

function isolatedAuth() {
  assertLocalBackupIsolation();
  return getAuth(createAdminApp());
}

export function sha256(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function assertSafeKey(key: string) {
  if (!KEY_PATTERN.test(key) || key.includes("..") || path.isAbsolute(key)) {
    throw new Error(`Unsafe object key: ${key}`);
  }
}

function objectPath(root: string, key: string) {
  assertSafeKey(key);
  return path.join(root, ...key.split("/"));
}

async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

async function walkFiles(root: string, prefix = ""): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const keys: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) keys.push(...(await walkFiles(path.join(root, entry.name), relative)));
    else keys.push(relative);
  }
  return keys.sort();
}

async function recordFile(root: string, key: string): Promise<ObjectRecord> {
  const buffer = await readFile(objectPath(root, key));
  return { key, size: buffer.length, sha256: sha256(buffer) };
}

async function exportDocumentTree(ref: DocumentReference, docs: FirestoreExportDoc[]) {
  const snapshot = await ref.get();
  if (snapshot.exists) {
    docs.push({
      path: ref.path,
      id: ref.id,
      data: (snapshot.data() ?? {}) as Record<string, unknown>,
    });
  }
  const collections = await ref.listCollections();
  for (const collection of collections) {
    const children = await collection.listDocuments();
    for (const child of children) {
      await exportDocumentTree(child, docs);
    }
  }
}

function collectionCounts(docs: FirestoreExportDoc[]) {
  const collections: Record<string, number> = {};
  for (const doc of docs) {
    const parts = doc.path.split("/");
    const collectionPath = parts.filter((_, index) => index % 2 === 0).join("/");
    collections[collectionPath] = (collections[collectionPath] ?? 0) + 1;
  }
  return collections;
}

export async function exportFirestoreSample(documentPaths: string[]) {
  const db = isolatedDb();
  const docs: FirestoreExportDoc[] = [];
  for (const documentPath of documentPaths) {
    await exportDocumentTree(db.doc(documentPath), docs);
  }
  docs.sort((left, right) => left.path.localeCompare(right.path));
  return docs;
}

export async function exportAuthSample(uids: string[]): Promise<AuthExportUser[]> {
  const auth = isolatedAuth();
  const db = isolatedDb();
  const users: AuthExportUser[] = [];
  for (const uid of uids) {
    const record: UserRecord = await auth.getUser(uid);
    const profile = await db.collection("users").doc(uid).get();
    users.push({
      uid: record.uid,
      email: record.email ?? "",
      displayName: record.displayName ?? "",
      disabled: record.disabled,
      role: String(profile.data()?.role ?? ""),
      status: String(profile.data()?.status ?? ""),
    });
  }
  return users.sort((left, right) => left.uid.localeCompare(right.uid));
}

export async function putLiveObject(liveDir: string, key: string, contents: Buffer | string) {
  const file = objectPath(liveDir, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

export async function deleteLiveObject(liveDir: string, key: string) {
  await rm(objectPath(liveDir, key), { force: true });
}

export async function readObject(root: string, key: string) {
  return readFile(objectPath(root, key));
}

async function copyVerified(sourceRoot: string, destRoot: string, key: string) {
  const source = await recordFile(sourceRoot, key);
  const destFile = objectPath(destRoot, key);
  await mkdir(path.dirname(destFile), { recursive: true });
  await writeFile(destFile, await readFile(objectPath(sourceRoot, key)));
  const copied = await recordFile(destRoot, key);
  if (copied.size !== source.size || copied.sha256 !== source.sha256) {
    throw new Error(`Backup copy verification failed for ${key}`);
  }
  return copied;
}

function firestoreExportPath(backupDir: string, date: string) {
  return path.join(backupDir, "firestore", "daily", date, "export.json");
}

function authExportPath(backupDir: string, date: string) {
  return path.join(backupDir, "auth", "daily", date, "users.json");
}

function manifestPath(backupDir: string, date: string, partial = false) {
  return path.join(backupDir, "manifests", partial ? `${date}.partial.json` : `${date}.json`);
}

function incompleteMarker(backupDir: string, date: string) {
  return path.join(backupDir, "manifests", `${date}.incomplete`);
}

export async function readManifest(backupDir: string, date: string) {
  return readJson<BackupManifest>(manifestPath(backupDir, date));
}

export async function successfulManifestExists(backupDir: string, date: string) {
  try {
    const manifest = await readManifest(backupDir, date);
    return manifest.status === "success";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

type RunOptions = {
  date: string;
  documentPaths: string[];
  authUids: string[];
  interruptAfterObjects?: number;
  resume?: boolean;
};

export async function runLocalBackup(roots: BackupRoots, options: RunOptions) {
  assertLocalBackupIsolation();
  if (!DATE_PATTERN.test(options.date)) throw new Error("Backup date must be YYYY-MM-DD.");

  const partialFile = manifestPath(roots.backupDir, options.date, true);
  const successFile = manifestPath(roots.backupDir, options.date);
  await mkdir(path.dirname(successFile), { recursive: true });
  await writeFile(incompleteMarker(roots.backupDir, options.date), "incomplete\n");
  await rm(successFile, { force: true });

  let copied: ObjectRecord[] = [];
  if (options.resume) {
    try {
      const partial = await readJson<BackupManifest>(partialFile);
      copied = partial.r2.objects;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  const firestoreDocs = await exportFirestoreSample(options.documentPaths);
  await writeJson(firestoreExportPath(roots.backupDir, options.date), { documents: firestoreDocs });

  const authUsers = await exportAuthSample(options.authUids);
  await writeJson(authExportPath(roots.backupDir, options.date), { users: authUsers });

  const liveKeys = (await walkFiles(roots.liveDir)).filter((key) => KEY_PATTERN.test(key));

  const writePartial = async (status: BackupStatus) => {
    const manifest: BackupManifest = {
      status,
      date: options.date,
      firestore: { documentCount: firestoreDocs.length, collections: collectionCounts(firestoreDocs) },
      auth: {
        userCount: authUsers.length,
        roles: authUsers.reduce<Record<string, number>>((counts, user) => {
          counts[user.role] = (counts[user.role] ?? 0) + 1;
          return counts;
        }, {}),
      },
      r2: { objectCount: copied.length, objects: copied },
      components: {
        firestore: firestoreDocs.length > 0,
        auth: authUsers.length > 0,
        r2: copied.length === liveKeys.length && liveKeys.length > 0,
        manifest: false,
      },
    };
    await writeJson(partialFile, manifest);
    return manifest;
  };

  await writePartial("incomplete");

  for (const key of liveKeys) {
    const live = await recordFile(roots.liveDir, key);
    let existing: ObjectRecord | undefined;
    try {
      existing = await recordFile(roots.backupDir, key);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    if (existing && existing.sha256 === live.sha256 && existing.size === live.size) {
      copied = [...copied.filter((item) => item.key !== key), existing].sort((left, right) => left.key.localeCompare(right.key));
      await writePartial("incomplete");
      continue;
    }

    if (existing) {
      const versionFile = path.join(roots.backupDir, "versions", options.date, ...key.split("/"));
      await mkdir(path.dirname(versionFile), { recursive: true });
      await writeFile(versionFile, await readFile(objectPath(roots.backupDir, key)));
    }

    const incompleteFile = path.join(roots.backupDir, "incomplete", options.date, ...key.split("/"));
    await mkdir(path.dirname(incompleteFile), { recursive: true });
    await writeFile(incompleteFile, await readFile(objectPath(roots.liveDir, key)));
    const staged = await readFile(incompleteFile);
    if (staged.length !== live.size || sha256(staged) !== live.sha256) {
      throw new Error(`Staged copy verification failed for ${key}`);
    }

    const copiedRecord = await copyVerified(roots.liveDir, roots.backupDir, key);
    copied = [...copied.filter((item) => item.key !== key), copiedRecord].sort((left, right) => left.key.localeCompare(right.key));
    await writePartial("incomplete");

    if (options.interruptAfterObjects !== undefined && copied.length >= options.interruptAfterObjects && copied.length < liveKeys.length) {
      throw new BackupInterruptedError();
    }
  }

  for (const key of liveKeys) {
    const live = await recordFile(roots.liveDir, key);
    const backup = await recordFile(roots.backupDir, key);
    if (live.size !== backup.size || live.sha256 !== backup.sha256) {
      throw new Error(`Final object verification failed for ${key}`);
    }
  }

  const success: BackupManifest = {
    status: "success",
    date: options.date,
    firestore: { documentCount: firestoreDocs.length, collections: collectionCounts(firestoreDocs) },
    auth: {
      userCount: authUsers.length,
      roles: authUsers.reduce<Record<string, number>>((counts, user) => {
        counts[user.role] = (counts[user.role] ?? 0) + 1;
        return counts;
      }, {}),
    },
    r2: { objectCount: liveKeys.length, objects: await Promise.all(liveKeys.map((key) => recordFile(roots.backupDir, key))) },
    components: {
      firestore: firestoreDocs.length > 0,
      auth: authUsers.length > 0,
      r2: liveKeys.length > 0,
      manifest: true,
    },
  };

  if (!success.components.firestore || !success.components.auth || !success.components.r2) {
    throw new Error("Backup is missing a required component.");
  }

  await writeJson(successFile, success);
  await rm(incompleteMarker(roots.backupDir, options.date), { force: true });
  return success;
}

async function assertSuccessfulBackup(backupDir: string, date: string) {
  try {
    const manifest = await readManifest(backupDir, date);
    if (manifest.status !== "success" || !manifest.components.firestore || !manifest.components.auth || !manifest.components.r2 || !manifest.components.manifest) {
      throw new Error("Refusing to restore an incomplete backup.");
    }
    return manifest;
  } catch (error) {
    if (error instanceof Error && error.message === "Refusing to restore an incomplete backup.") throw error;
    throw new Error("Refusing to restore an incomplete backup.");
  }
}

export async function restoreFirestoreDataset(backupDir: string, restoreDir: string, date: string) {
  await assertSuccessfulBackup(backupDir, date);
  const exported = await readJson<{ documents: FirestoreExportDoc[] }>(firestoreExportPath(backupDir, date));
  const restored = new Map<string, FirestoreExportDoc>();
  for (const doc of exported.documents) {
    restored.set(doc.path, doc);
    await writeJson(path.join(restoreDir, "firestore", `${doc.path}.json`), doc);
  }
  return restored;
}

export async function restoreAuthDataset(backupDir: string, restoreDir: string, date: string) {
  await assertSuccessfulBackup(backupDir, date);
  const exported = await readJson<{ users: AuthExportUser[] }>(authExportPath(backupDir, date));
  const restored = new Map<string, AuthExportUser>();
  for (const user of exported.users) {
    restored.set(user.uid, user);
    await writeJson(path.join(restoreDir, "auth", `${user.uid}.json`), user);
  }
  return restored;
}

export async function recoverObject(backupDir: string, liveDir: string, key: string) {
  await copyVerified(backupDir, liveDir, key);
  return recordFile(liveDir, key);
}

export async function readVersion(backupDir: string, date: string, key: string) {
  const file = path.join(backupDir, "versions", date, ...key.split("/"));
  const buffer = await readFile(file);
  return { key, size: buffer.length, sha256: sha256(buffer), buffer };
}

export async function fileExists(file: string) {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function successManifestFile(backupDir: string, date: string) {
  return manifestPath(backupDir, date);
}

export function incompleteMarkerFile(backupDir: string, date: string) {
  return incompleteMarker(backupDir, date);
}
