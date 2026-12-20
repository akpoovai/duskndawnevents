import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const KEY_PATTERN = /^(events|clients|album-projects)\//;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const VERSION_RETENTION_DAYS = 30;
const DELETED_RETENTION_DAYS = 90;
const RESERVED_PREFIXES = ["versions/", "incomplete/", "manifests/", ".metadata/"];

export type ObjectMetadata = {
  contentType: string;
  cacheControl: string;
  originalFilename: string;
};

export type StoredObject = {
  key: string;
  size: number;
  sha256: string;
  metadata: ObjectMetadata;
};

export type ManifestObject = StoredObject & {
  state: "current" | "deleted-from-live";
  deletedAt?: string;
};

export type ManifestVersion = StoredObject & {
  versionDate: string;
};

export type R2BackupManifest = {
  status: "incomplete" | "success" | "failed";
  date: string;
  objectCount: number;
  objects: ManifestObject[];
  versions: ManifestVersion[];
};

export type R2BackupRoots = {
  workDir: string;
  liveBucket: string;
  backupBucket: string;
};

export class R2BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "R2BackupError";
  }
}

export class R2BackupInterruptedError extends R2BackupError {
  constructor(message = "R2 backup copy was interrupted.") {
    super(message);
    this.name = "R2BackupInterruptedError";
  }
}

export function sha256(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function assertR2BackupIsolation() {
  if (process.env.PORT === "3000") {
    throw new R2BackupError("Refusing R2 backup simulation: port 3000 must not be used.");
  }
  if (process.env.R2_ACCOUNT_ID !== "dusk-dawn-test" || process.env.R2_BUCKET_NAME !== "dusk-dawn-test-disabled") {
    throw new R2BackupError("Refusing R2 backup simulation: live R2 bucket settings are present.");
  }
  if (process.env.R2_ACCESS_KEY_ID !== "test-only-access-key" || process.env.R2_SECRET_ACCESS_KEY !== "test-only-secret") {
    throw new R2BackupError("Refusing R2 backup simulation: live R2 credentials are present.");
  }
  if (process.env.R2_ENDPOINT !== "http://127.0.0.1:0") {
    throw new R2BackupError("Refusing R2 backup simulation: R2 is not pointed at mocked local storage.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "") {
    throw new R2BackupError("Refusing R2 backup simulation: live credentials are present.");
  }
}

function assertSafeKey(key: string) {
  if (!KEY_PATTERN.test(key) || key.includes("..") || path.isAbsolute(key) || key.includes("\\")) {
    throw new R2BackupError(`Unsafe object key: ${key}`);
  }
}

function objectFile(bucket: string, key: string) {
  assertSafeKey(key);
  return path.join(bucket, ...key.split("/"));
}

function metadataFile(bucket: string, key: string) {
  assertSafeKey(key);
  return path.join(bucket, ".metadata", ...key.split("/")) + ".json";
}

function versionFile(bucket: string, date: string, key: string) {
  assertSafeKey(key);
  return path.join(bucket, "versions", date, ...key.split("/"));
}

function versionMetadataFile(bucket: string, date: string, key: string) {
  assertSafeKey(key);
  return path.join(bucket, "versions", date, ".metadata", ...key.split("/")) + ".json";
}

function incompleteFile(bucket: string, date: string, key: string) {
  assertSafeKey(key);
  return path.join(bucket, "incomplete", date, ...key.split("/"));
}

function manifestFile(bucket: string, date: string, partial = false) {
  return path.join(bucket, "manifests", partial ? `${date}.partial.json` : `${date}.json`);
}

function incompleteMarker(bucket: string, date: string) {
  return path.join(bucket, "manifests", `${date}.incomplete`);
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

function isMediaKey(key: string) {
  return KEY_PATTERN.test(key) && !RESERVED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

async function readMetadata(file: string): Promise<ObjectMetadata> {
  return readJson<ObjectMetadata>(file);
}

async function recordObject(bucket: string, key: string): Promise<StoredObject> {
  const buffer = await readFile(objectFile(bucket, key));
  return {
    key,
    size: buffer.length,
    sha256: sha256(buffer),
    metadata: await readMetadata(metadataFile(bucket, key)),
  };
}

function sameObject(left: StoredObject, right: StoredObject) {
  return left.size === right.size
    && left.sha256 === right.sha256
    && left.metadata.contentType === right.metadata.contentType
    && left.metadata.cacheControl === right.metadata.cacheControl
    && left.metadata.originalFilename === right.metadata.originalFilename;
}

async function copyObject(sourceBucket: string, destBucket: string, key: string) {
  const source = await recordObject(sourceBucket, key);
  const dest = objectFile(destBucket, key);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, await readFile(objectFile(sourceBucket, key)));
  await writeJson(metadataFile(destBucket, key), source.metadata);
  const copied = await recordObject(destBucket, key);
  if (!sameObject(source, copied)) {
    throw new R2BackupError(`Backup copy verification failed for ${key}`);
  }
  return copied;
}

export async function putBucketObject(
  bucket: string,
  key: string,
  contents: Buffer | string,
  metadata: ObjectMetadata,
) {
  assertR2BackupIsolation();
  const file = objectFile(bucket, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
  await writeJson(metadataFile(bucket, key), metadata);
  return recordObject(bucket, key);
}

export async function getBucketObject(bucket: string, key: string) {
  const buffer = await readFile(objectFile(bucket, key));
  return {
    buffer,
    ...(await recordObject(bucket, key)),
  };
}

export async function deleteBucketObject(bucket: string, key: string) {
  await rm(objectFile(bucket, key), { force: true });
  await rm(metadataFile(bucket, key), { force: true });
}

export async function listMediaKeys(bucket: string) {
  return (await walkFiles(bucket)).filter(isMediaKey);
}

export async function objectExists(bucket: string, key: string) {
  try {
    await stat(objectFile(bucket, key));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function readManifest(backupBucket: string, date: string) {
  return readJson<R2BackupManifest>(manifestFile(backupBucket, date));
}

export async function successfulManifestExists(backupBucket: string, date: string) {
  try {
    return (await readManifest(backupBucket, date)).status === "success";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function successManifestFile(backupBucket: string, date: string) {
  return manifestFile(backupBucket, date);
}

export function incompleteMarkerFile(backupBucket: string, date: string) {
  return incompleteMarker(backupBucket, date);
}

async function listSuccessfulDates(backupBucket: string) {
  const files = await walkFiles(path.join(backupBucket, "manifests"));
  const dates: string[] = [];
  for (const file of files) {
    if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(file)) continue;
    const date = file.slice(0, 10);
    if (await successfulManifestExists(backupBucket, date)) dates.push(date);
  }
  return dates.sort();
}

export async function newestSuccessfulDate(backupBucket: string) {
  const dates = await listSuccessfulDates(backupBucket);
  return dates.at(-1) ?? null;
}

async function readVersion(backupBucket: string, date: string, key: string): Promise<ManifestVersion> {
  const buffer = await readFile(versionFile(backupBucket, date, key));
  return {
    key,
    versionDate: date,
    size: buffer.length,
    sha256: sha256(buffer),
    metadata: await readMetadata(versionMetadataFile(backupBucket, date, key)),
  };
}

export async function getBackupVersion(backupBucket: string, date: string, key: string) {
  const buffer = await readFile(versionFile(backupBucket, date, key));
  return { buffer, ...(await readVersion(backupBucket, date, key)) };
}

async function listVersions(backupBucket: string): Promise<ManifestVersion[]> {
  const files = (await walkFiles(path.join(backupBucket, "versions"))).filter((file) => {
    const parts = file.split("/");
    return parts.length >= 2 && DATE_PATTERN.test(parts[0]) && isMediaKey(parts.slice(1).join("/"));
  });
  const versions: ManifestVersion[] = [];
  for (const file of files) {
    const [versionDate, ...keyParts] = file.split("/");
    versions.push(await readVersion(backupBucket, versionDate, keyParts.join("/")));
  }
  return versions.sort((left, right) => `${left.versionDate}:${left.key}`.localeCompare(`${right.versionDate}:${right.key}`));
}

async function previousDeletedObjects(backupBucket: string) {
  const newest = await newestSuccessfulDate(backupBucket);
  if (!newest) return [] as ManifestObject[];
  const manifest = await readManifest(backupBucket, newest);
  return manifest.objects.filter((object) => object.state === "deleted-from-live");
}

type RunOptions = {
  date: string;
  interruptAfterObjects?: number;
  resume?: boolean;
};

export async function runR2Backup(roots: R2BackupRoots, options: RunOptions) {
  assertR2BackupIsolation();
  if (!DATE_PATTERN.test(options.date)) throw new R2BackupError("Backup date must be YYYY-MM-DD.");
  if (path.resolve(roots.liveBucket) === path.resolve(roots.backupBucket)) {
    throw new R2BackupError("Live and backup buckets must be separate local directories.");
  }

  await mkdir(path.join(roots.backupBucket, "manifests"), { recursive: true });
  await writeFile(incompleteMarker(roots.backupBucket, options.date), "incomplete\n");
  await rm(manifestFile(roots.backupBucket, options.date), { force: true });

  const liveKeys = await listMediaKeys(roots.liveBucket);
  const retainedDeleted = (await previousDeletedObjects(roots.backupBucket)).filter(
    (object) => !liveKeys.includes(object.key),
  );

  const copied: ManifestObject[] = [];
  if (options.resume) {
    try {
      const partial = await readJson<R2BackupManifest>(manifestFile(roots.backupBucket, options.date, true));
      copied.push(...partial.objects.filter((object) => object.state === "current"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  const writePartial = async () => {
    const manifest: R2BackupManifest = {
      status: "incomplete",
      date: options.date,
      objectCount: copied.length,
      objects: [...copied].sort((left, right) => left.key.localeCompare(right.key)),
      versions: await listVersions(roots.backupBucket),
    };
    await writeJson(manifestFile(roots.backupBucket, options.date, true), manifest);
    return manifest;
  };

  await writePartial();

  for (const key of liveKeys) {
    const live = await recordObject(roots.liveBucket, key);
    let existing: StoredObject | undefined;
    try {
      existing = await recordObject(roots.backupBucket, key);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    if (existing && sameObject(existing, live)) {
      const current = { ...existing, state: "current" as const };
      const index = copied.findIndex((item) => item.key === key);
      if (index >= 0) copied[index] = current;
      else copied.push(current);
      await writePartial();
      continue;
    }

    if (existing) {
      const versionPath = versionFile(roots.backupBucket, options.date, key);
      await mkdir(path.dirname(versionPath), { recursive: true });
      await writeFile(versionPath, await readFile(objectFile(roots.backupBucket, key)));
      await writeJson(versionMetadataFile(roots.backupBucket, options.date, key), existing.metadata);
    }

    const staged = incompleteFile(roots.backupBucket, options.date, key);
    await mkdir(path.dirname(staged), { recursive: true });
    await writeFile(staged, await readFile(objectFile(roots.liveBucket, key)));
    const stagedBytes = await readFile(staged);
    if (stagedBytes.length !== live.size || sha256(stagedBytes) !== live.sha256) {
      throw new R2BackupError(`Staged copy verification failed for ${key}`);
    }

    const copiedRecord = await copyObject(roots.liveBucket, roots.backupBucket, key);
    const current = { ...copiedRecord, state: "current" as const };
    const index = copied.findIndex((item) => item.key === key);
    if (index >= 0) copied[index] = current;
    else copied.push(current);
    await writePartial();

    if (
      options.interruptAfterObjects !== undefined
      && copied.filter((item) => item.state === "current").length >= options.interruptAfterObjects
      && copied.filter((item) => item.state === "current").length < liveKeys.length
    ) {
      throw new R2BackupInterruptedError();
    }
  }

  const deleted: ManifestObject[] = [];
  const backupKeys = await listMediaKeys(roots.backupBucket);
  for (const key of backupKeys) {
    if (liveKeys.includes(key)) continue;
    const backup = await recordObject(roots.backupBucket, key);
    const previous = retainedDeleted.find((object) => object.key === key);
    deleted.push({
      ...backup,
      state: "deleted-from-live",
      deletedAt: previous?.deletedAt ?? options.date,
    });
  }

  for (const key of liveKeys) {
    const live = await recordObject(roots.liveBucket, key);
    const backup = await recordObject(roots.backupBucket, key);
    if (!sameObject(live, backup)) {
      throw new R2BackupError(`Final object verification failed for ${key}`);
    }
  }

  const objects = [...copied.filter((item) => item.state === "current"), ...deleted]
    .sort((left, right) => left.key.localeCompare(right.key));
  const uniqueKeys = new Set(objects.map((object) => object.key));
  if (uniqueKeys.size !== objects.length) {
    throw new R2BackupError("Backup manifest contains duplicate object keys.");
  }

  const success: R2BackupManifest = {
    status: "success",
    date: options.date,
    objectCount: objects.length,
    objects,
    versions: await listVersions(roots.backupBucket),
  };
  await writeJson(manifestFile(roots.backupBucket, options.date), success);
  await rm(incompleteMarker(roots.backupBucket, options.date), { force: true });
  await rm(path.join(roots.backupBucket, "incomplete", options.date), { recursive: true, force: true });
  return success;
}

export async function verifyBackup(backupBucket: string, date: string) {
  const manifest = await readManifest(backupBucket, date);
  const missing: string[] = [];
  const corrupted: string[] = [];
  for (const object of manifest.objects) {
    try {
      const current = await recordObject(backupBucket, object.key);
      if (current.size !== object.size || current.sha256 !== object.sha256) corrupted.push(object.key);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") missing.push(object.key);
      else throw error;
    }
  }
  return {
    ok: missing.length === 0 && corrupted.length === 0 && manifest.status === "success",
    missing,
    corrupted,
    status: manifest.status,
  };
}

export async function restoreObject(backupBucket: string, liveBucket: string, key: string) {
  await copyObject(backupBucket, liveBucket, key);
  return recordObject(liveBucket, key);
}

function daysBetween(earlier: string, later: string) {
  const start = Date.parse(`${earlier}T00:00:00Z`);
  const end = Date.parse(`${later}T00:00:00Z`);
  return Math.floor((end - start) / 86_400_000);
}

export async function runRetentionCleanup(backupBucket: string, now: string) {
  assertR2BackupIsolation();
  if (!DATE_PATTERN.test(now)) throw new R2BackupError("Cleanup date must be YYYY-MM-DD.");
  const newest = await newestSuccessfulDate(backupBucket);
  if (!newest) throw new R2BackupError("Cleanup requires a successful backup.");
  const newestManifest = await readManifest(backupBucket, newest);
  const protectedKeys = new Set(
    newestManifest.objects.filter((object) => object.state === "current").map((object) => object.key),
  );

  const removedVersions: string[] = [];
  for (const version of await listVersions(backupBucket)) {
    if (daysBetween(version.versionDate, now) > VERSION_RETENTION_DAYS) {
      await rm(versionFile(backupBucket, version.versionDate, version.key), { force: true });
      await rm(versionMetadataFile(backupBucket, version.versionDate, version.key), { force: true });
      removedVersions.push(`${version.versionDate}:${version.key}`);
    }
  }

  const removedDeleted: string[] = [];
  for (const object of newestManifest.objects.filter((item) => item.state === "deleted-from-live")) {
    const deletedAt = object.deletedAt ?? newest;
    if (daysBetween(deletedAt, now) > DELETED_RETENTION_DAYS && !protectedKeys.has(object.key)) {
      await deleteBucketObject(backupBucket, object.key);
      removedDeleted.push(object.key);
    }
  }

  for (const key of protectedKeys) {
    if (!(await objectExists(backupBucket, key))) {
      throw new R2BackupError("Cleanup removed an object from the newest successful backup.");
    }
  }
  if (!(await successfulManifestExists(backupBucket, newest))) {
    throw new R2BackupError("Cleanup removed the newest successful backup manifest.");
  }

  return {
    newestSuccessfulDate: newest,
    removedVersions,
    removedDeleted,
    remainingCurrentKeys: [...protectedKeys].sort(),
  };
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

export async function corruptBackupObject(backupBucket: string, key: string) {
  await writeFile(objectFile(backupBucket, key), "corrupted-bytes");
}
