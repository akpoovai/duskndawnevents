import { chmod, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";

export const SOURCE_PROJECT_ID = "dusk-dawn-test";
export const RESTORE_PROJECT_ID = "dusk-dawn-restore-test";
export const SOURCE_AUTH_HOST = "127.0.0.1:9099";
export const SOURCE_FIRESTORE_HOST = "127.0.0.1:8080";
export const RESTORE_AUTH_HOST = "127.0.0.1:9098";
export const RESTORE_FIRESTORE_HOST = "127.0.0.1:8081";
export const EMULATOR_HASH_ALGORITHM = "EMULATOR_FAKE";

export type HashParameters = {
  algorithm: string;
  sourceProjectId: string;
};

export type AuthBackupUser = {
  uid: string;
  email: string;
  displayName: string;
  disabled: boolean;
  passwordHash: string;
  passwordSalt: string;
  role: string;
  status: string;
};

export type AuthBackupFile = {
  sourceProjectId: string;
  users: AuthBackupUser[];
};

export class AuthBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthBackupError";
  }
}

export function assertAuthBackupIsolation() {
  if (process.env.FIREBASE_PROJECT_ID !== SOURCE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== SOURCE_PROJECT_ID) {
    throw new AuthBackupError("Refusing Auth backup: the test project id is not dusk-dawn-test.");
  }
  if (process.env.FIRESTORE_EMULATOR_HOST !== SOURCE_FIRESTORE_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST !== SOURCE_AUTH_HOST) {
    throw new AuthBackupError("Refusing Auth backup: Firebase is not pointed at the local source emulators.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
    throw new AuthBackupError("Refusing Auth backup: live credentials are present.");
  }
  if (process.env.PORT === "3000") {
    throw new AuthBackupError("Refusing Auth backup: port 3000 must not be used.");
  }
  if (!RESTORE_AUTH_HOST.startsWith("127.0.0.1:") || !RESTORE_FIRESTORE_HOST.startsWith("127.0.0.1:")) {
    throw new AuthBackupError("Refusing Auth backup: the restore project is not local.");
  }
}

function sourceAuth() {
  assertAuthBackupIsolation();
  const app = createAdminApp();
  if (app.options.projectId !== SOURCE_PROJECT_ID) {
    throw new AuthBackupError("Refusing Auth backup: Firebase Admin is not using dusk-dawn-test.");
  }
  return getAuth(app);
}

function sourceDb() {
  assertAuthBackupIsolation();
  return getFirestore(createAdminApp());
}

function ownerHeaders() {
  return {
    "content-type": "application/json",
    authorization: "Bearer owner",
  };
}

async function writeSecretJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value)}\n`, { mode: 0o600 });
  await chmod(file, 0o600);
}

export function sourceHashParameters(): HashParameters {
  return {
    algorithm: EMULATOR_HASH_ALGORITHM,
    sourceProjectId: SOURCE_PROJECT_ID,
  };
}

export function assertHashParameters(actual: HashParameters | null | undefined, expected: HashParameters) {
  if (!actual || !actual.algorithm || !actual.sourceProjectId) {
    throw new AuthBackupError("Password-hash parameters are missing.");
  }
  if (actual.algorithm !== expected.algorithm || actual.sourceProjectId !== expected.sourceProjectId) {
    throw new AuthBackupError("Password-hash parameters are incorrect.");
  }
}

export async function exportAuthBackup(uids: string[], backupDir: string) {
  const auth = sourceAuth();
  const db = sourceDb();
  const users: AuthBackupUser[] = [];
  for (const uid of uids) {
    const record = await auth.getUser(uid);
    if (!record.passwordHash || !record.passwordSalt) {
      throw new AuthBackupError("Auth export is missing a password hash or salt.");
    }
    const profile = await db.collection("users").doc(uid).get();
    users.push({
      uid: record.uid,
      email: record.email ?? "",
      displayName: record.displayName ?? "",
      disabled: record.disabled,
      passwordHash: record.passwordHash,
      passwordSalt: record.passwordSalt,
      role: String(profile.data()?.role ?? ""),
      status: String(profile.data()?.status ?? ""),
    });
  }

  const authFile = path.join(backupDir, "auth", "users.json");
  const hashFile = path.join(backupDir, "auth", "hash-parameters.json");
  await writeSecretJson(authFile, { sourceProjectId: SOURCE_PROJECT_ID, users } satisfies AuthBackupFile);
  await writeSecretJson(hashFile, sourceHashParameters());
  return {
    userCount: users.length,
    hashCount: users.filter((user) => user.passwordHash && user.passwordSalt).length,
    disabledCount: users.filter((user) => user.disabled).length,
    uids: users.map((user) => user.uid),
    roles: users.reduce<Record<string, number>>((counts, user) => {
      counts[user.role] = (counts[user.role] ?? 0) + 1;
      return counts;
    }, {}),
  };
}

async function readBackup(backupDir: string) {
  const authFile = path.join(backupDir, "auth", "users.json");
  const hashFile = path.join(backupDir, "auth", "hash-parameters.json");
  let backup: AuthBackupFile;
  let parameters: HashParameters | null = null;
  try {
    backup = JSON.parse(await readFile(authFile, "utf8")) as AuthBackupFile;
  } catch {
    throw new AuthBackupError("Auth backup file is missing.");
  }
  try {
    parameters = JSON.parse(await readFile(hashFile, "utf8")) as HashParameters;
  } catch {
    parameters = null;
  }
  return { backup, parameters };
}

export async function inspectAuthBackup(backupDir: string) {
  const { backup, parameters } = await readBackup(backupDir);
  const usersStat = await stat(path.join(backupDir, "auth", "users.json"));
  const hashStat = await stat(path.join(backupDir, "auth", "hash-parameters.json")).catch(() => null);
  return {
    userCount: backup.users.length,
    hashCount: backup.users.filter((user) => Boolean(user.passwordHash) && Boolean(user.passwordSalt)).length,
    disabledCount: backup.users.filter((user) => user.disabled).length,
    users: backup.users.map((user) => ({
      uid: user.uid,
      email: user.email,
      disabled: user.disabled,
      role: user.role,
      status: user.status,
      hasPasswordHash: Boolean(user.passwordHash),
      hasPasswordSalt: Boolean(user.passwordSalt),
    })),
    hashParametersPresent: Boolean(parameters?.algorithm && parameters?.sourceProjectId),
    hashAlgorithm: parameters?.algorithm ?? "",
    usersFileMode: usersStat.mode & 0o777,
    hashFileMode: hashStat ? hashStat.mode & 0o777 : 0,
  };
}

async function restoreRequest(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new AuthBackupError("Restore project rejected the Auth import.");
  }
}

async function writeRestoreDocument(collection: string, id: string, data: Record<string, unknown>) {
  const fields: Record<string, { stringValue: string }> = {};
  for (const [key, value] of Object.entries(data)) {
    fields[key] = { stringValue: String(value) };
  }
  const url = `http://${RESTORE_FIRESTORE_HOST}/v1/projects/${RESTORE_PROJECT_ID}/databases/(default)/documents/${collection}/${encodeURIComponent(id)}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: ownerHeaders(),
    body: JSON.stringify({ fields }),
  });
  if (!response.ok) {
    throw new AuthBackupError("Restore project rejected the Firestore user document.");
  }
}

export async function restoreAuthBackup(backupDir: string, hashParameters?: HashParameters | null) {
  assertAuthBackupIsolation();
  if (!(await restoreEmulatorReady())) {
    throw new AuthBackupError("The isolated restore emulators are not reachable.");
  }
  const { backup, parameters } = await readBackup(backupDir);
  assertHashParameters(hashParameters === undefined ? parameters : hashParameters, sourceHashParameters());
  if (backup.sourceProjectId !== SOURCE_PROJECT_ID) {
    throw new AuthBackupError("Auth backup is not from the isolated source project.");
  }

  await restoreRequest(`http://${RESTORE_AUTH_HOST}/identitytoolkit.googleapis.com/v1/projects/${RESTORE_PROJECT_ID}/accounts:batchCreate`, {
    hashAlgorithm: EMULATOR_HASH_ALGORITHM,
    users: backup.users.map((user) => ({
      localId: user.uid,
      email: user.email,
      displayName: user.displayName,
      disabled: user.disabled,
      passwordHash: user.passwordHash,
      salt: user.passwordSalt,
    })),
  });

  for (const user of backup.users) {
    await writeRestoreDocument("users", user.uid, {
      role: user.role,
      status: user.status,
      email: user.email,
      name: user.displayName,
    });
  }

  return { restoredCount: backup.users.length };
}

async function lookupRestoredAuthUser(uid: string) {
  const response = await fetch(
    `http://${RESTORE_AUTH_HOST}/identitytoolkit.googleapis.com/v1/projects/${RESTORE_PROJECT_ID}/accounts:lookup`,
    {
      method: "POST",
      headers: ownerHeaders(),
      body: JSON.stringify({ localId: [uid] }),
    },
  );
  if (!response.ok) throw new AuthBackupError("Could not read the restored Auth user.");
  const body = (await response.json()) as {
    users?: Array<{ localId?: string; email?: string; disabled?: boolean; passwordHash?: string; salt?: string }>;
  };
  return body.users?.[0] ?? null;
}

export async function readRestoredAuthUser(uid: string) {
  const user = await lookupRestoredAuthUser(uid);
  if (!user?.localId) throw new AuthBackupError("Restored Auth user was not found.");
  return {
    uid: user.localId,
    email: user.email ?? "",
    disabled: Boolean(user.disabled),
    hasPasswordHash: Boolean(user.passwordHash),
    hasPasswordSalt: Boolean(user.salt),
  };
}

export async function restoredAuthUserExists(uid: string) {
  try {
    const user = await lookupRestoredAuthUser(uid);
    return Boolean(user?.localId);
  } catch {
    return false;
  }
}

export async function restoredHashesMatchBackup(backupDir: string) {
  const { backup } = await readBackup(backupDir);
  for (const user of backup.users) {
    const restored = await lookupRestoredAuthUser(user.uid);
    if (!restored?.passwordHash || !restored.salt) return false;
    if (restored.passwordHash !== user.passwordHash || restored.salt !== user.passwordSalt) return false;
  }
  return backup.users.length > 0;
}

export async function readRestoredUserDocument(uid: string) {
  const response = await fetch(
    `http://${RESTORE_FIRESTORE_HOST}/v1/projects/${RESTORE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
    { headers: { authorization: "Bearer owner" } },
  );
  if (!response.ok) throw new AuthBackupError("Restored Firestore user document was not found.");
  const body = (await response.json()) as { fields?: Record<string, { stringValue?: string }> };
  return {
    uid,
    role: body.fields?.role?.stringValue ?? "",
    status: body.fields?.status?.stringValue ?? "",
  };
}

export async function signInRestoredUser(email: string, password: string) {
  const response = await fetch(
    `http://${RESTORE_AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test-only-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const body = (await response.json()) as { localId?: string; error?: { message?: string } };
  return {
    ok: response.ok,
    uid: body.localId ?? "",
    disabled: body.error?.message === "USER_DISABLED",
  };
}

export async function clearRestoreProject(uids: string[]) {
  await Promise.all(
    uids.map(async (uid) => {
      await fetch(`http://${RESTORE_AUTH_HOST}/identitytoolkit.googleapis.com/v1/projects/${RESTORE_PROJECT_ID}/accounts:delete`, {
        method: "POST",
        headers: ownerHeaders(),
        body: JSON.stringify({ localId: uid }),
      }).catch(() => undefined);
      await fetch(
        `http://${RESTORE_FIRESTORE_HOST}/v1/projects/${RESTORE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
        { method: "DELETE", headers: { authorization: "Bearer owner" } },
      ).catch(() => undefined);
    }),
  );
}

export async function restoreEmulatorReady() {
  try {
    const auth = await fetch(`http://${RESTORE_AUTH_HOST}/`);
    const firestore = await fetch(`http://${RESTORE_FIRESTORE_HOST}/`);
    return auth.ok && firestore.ok;
  } catch {
    return false;
  }
}
