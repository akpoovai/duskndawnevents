import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAILY_KEEP = 14;
const WEEKLY_KEEP = 8;
const MONTHLY_KEEP = 6;
const VERSION_DAYS = 30;
const DELETED_DAYS = 90;
const INCOMPLETE_DAYS = 2;
const KEY_PATTERN = /^(events|clients|album-projects)\//;

export type BackupKind = "daily" | "weekly" | "monthly";

export type CleanupReport = {
  status: "success" | "blocked" | "refused" | "interrupted";
  retainedBackups: string[];
  eligibleBackups: string[];
  retainedObjects: string[];
  eligibleObjects: string[];
  deletedObjects: string[];
  blocked: Array<{ target: string; reason: string }>;
};

type ManifestObject = {
  key: string;
  state?: "current" | "deleted-from-live";
  deletedAt?: string;
};

type ListedBackup = {
  id: string;
  kind: BackupKind;
  date: string;
  status: string;
  objects: ManifestObject[];
  versions: Array<{ key: string; versionDate: string }>;
};

export class RetentionCleanupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetentionCleanupError";
  }
}

export class RetentionCleanupInterruptedError extends RetentionCleanupError {
  report?: CleanupReport;

  constructor(message = "Cleanup was interrupted.") {
    super(message);
    this.name = "RetentionCleanupInterruptedError";
  }
}

export function assertRetentionIsolation() {
  if (process.env.PORT === "3000") {
    throw new RetentionCleanupError("Refusing retention cleanup: port 3000 must not be used.");
  }
  if (process.env.FIREBASE_PROJECT_ID !== "dusk-dawn-test" || process.env.R2_BUCKET_NAME !== "dusk-dawn-test-disabled") {
    throw new RetentionCleanupError("Refusing retention cleanup: isolated test settings are missing.");
  }
  if (process.env.R2_ENDPOINT !== "http://127.0.0.1:0" || process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080") {
    throw new RetentionCleanupError("Refusing retention cleanup: emulators or mocked storage are not local.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
    throw new RetentionCleanupError("Refusing retention cleanup: live credentials are present.");
  }
}

function parseDate(value: string) {
  if (!DATE_PATTERN.test(value)) throw new RetentionCleanupError("Incorrect timestamp.");
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RetentionCleanupError("Incorrect timestamp.");
  }
  return date;
}

function daysBetween(earlier: string, later: string) {
  return Math.floor((parseDate(later).getTime() - parseDate(earlier).getTime()) / 86_400_000);
}

function isoWeekId(dateStr: string) {
  const date = parseDate(dateStr);
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function monthId(dateStr: string) {
  parseDate(dateStr);
  return dateStr.slice(0, 7);
}

function backupId(kind: BackupKind, date: string) {
  return `${kind}:${date}`;
}

async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

async function exists(file: string) {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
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

function exportDir(backupDir: string, component: "firestore" | "auth", kind: BackupKind, date: string) {
  return path.join(backupDir, component, kind, date);
}

function manifestPath(backupDir: string, kind: BackupKind, date: string) {
  return kind === "daily"
    ? path.join(backupDir, "manifests", `${date}.json`)
    : path.join(backupDir, "manifests", kind, `${date}.json`);
}

export async function writeSimulatedBackup(
  backupDir: string,
  kind: BackupKind,
  date: string,
  status: "success" | "failed" | "incomplete",
  objects: ManifestObject[] = [],
  versions: Array<{ key: string; versionDate: string }> = [],
) {
  parseDate(date);
  await writeJson(path.join(exportDir(backupDir, "firestore", kind, date), "export.json"), { date, kind, status });
  await writeJson(path.join(exportDir(backupDir, "auth", kind, date), "users.json"), { date, kind, status, users: [] });
  await writeJson(manifestPath(backupDir, kind, date), { status, date, kind, r2: { objects, versions } });
}

async function listManifestDates(backupDir: string, kind: BackupKind) {
  const root = kind === "daily" ? path.join(backupDir, "manifests") : path.join(backupDir, "manifests", kind);
  const files = await walkFiles(root);
  return files
    .filter((file) => (kind === "daily" ? /^\d{4}-\d{2}-\d{2}(?:\.duplicate)?\.json$/.test(file) : file.endsWith(".json")))
    .map((file) => file.replace(/\.duplicate\.json$/, "").replace(/\.json$/, ""));
}

async function listBackups(backupDir: string, kind: BackupKind): Promise<ListedBackup[]> {
  const dates = await listManifestDates(backupDir, kind);
  const backups: ListedBackup[] = [];
  for (const date of dates) {
    const file = date.endsWith(".duplicate")
      ? path.join(backupDir, "manifests", `${date}.json`)
      : manifestPath(backupDir, kind, date.replace(/\.duplicate$/, ""));
    const resolved = (await exists(manifestPath(backupDir, kind, date)))
      ? manifestPath(backupDir, kind, date)
      : file;
    if (!(await exists(resolved))) continue;
    const manifest = await readJson<{
      status?: string;
      date?: string;
      r2?: { objects?: ManifestObject[]; versions?: Array<{ key: string; versionDate: string }> };
    }>(resolved);
    backups.push({
      id: backupId(kind, manifest.date ?? date),
      kind,
      date: String(manifest.date ?? date),
      status: String(manifest.status ?? ""),
      objects: manifest.r2?.objects ?? [],
      versions: manifest.r2?.versions ?? [],
    });
  }
  return backups.sort((left, right) => right.date.localeCompare(left.date));
}

async function successfulCopyExists(backupDir: string, kind: BackupKind, date: string) {
  const file = manifestPath(backupDir, kind, date);
  if (!(await exists(file))) return false;
  const manifest = await readJson<{ status?: string }>(file);
  return manifest.status === "success"
    && (await exists(path.join(exportDir(backupDir, "firestore", kind, date), "export.json")))
    && (await exists(path.join(exportDir(backupDir, "auth", kind, date), "users.json")));
}

function latestSuccessful(backups: ListedBackup[]) {
  return backups.find((backup) => backup.status === "success") ?? null;
}

async function listR2Objects(r2BackupDir: string) {
  const files = await walkFiles(r2BackupDir);
  const current: string[] = [];
  const versions: Array<{ id: string; date: string; key: string }> = [];
  const incomplete: Array<{ id: string; date: string; key: string }> = [];
  for (const file of files) {
    if (file.startsWith("versions/")) {
      const [, date, ...keyParts] = file.split("/");
      const key = keyParts.join("/");
      if (DATE_PATTERN.test(date ?? "") && KEY_PATTERN.test(key) && !key.includes(".metadata/")) {
        versions.push({ id: `version:${date}:${key}`, date, key });
      }
      continue;
    }
    if (file.startsWith("incomplete/")) {
      const [, date, ...keyParts] = file.split("/");
      const key = keyParts.join("/");
      if (DATE_PATTERN.test(date ?? "") && KEY_PATTERN.test(key)) {
        incomplete.push({ id: `incomplete:${date}:${key}`, date, key });
      }
      continue;
    }
    if (KEY_PATTERN.test(file)) current.push(file);
  }
  return { current, versions, incomplete };
}

function emptyReport(): CleanupReport {
  return {
    status: "success",
    retainedBackups: [],
    eligibleBackups: [],
    retainedObjects: [],
    eligibleObjects: [],
    deletedObjects: [],
    blocked: [],
  };
}

export async function planAndRunCleanup(input: {
  backupDir: string;
  r2BackupDir: string;
  liveDir: string;
  now: string;
  interruptAfter?: number;
  resume?: boolean;
}) {
  assertRetentionIsolation();
  try {
    parseDate(input.now);
  } catch {
    const report = emptyReport();
    report.status = "blocked";
    report.blocked.push({ target: "now", reason: "Incorrect timestamp." });
    return report;
  }

  if (
    path.resolve(input.liveDir) === path.resolve(input.r2BackupDir)
    || path.resolve(input.liveDir) === path.resolve(input.backupDir)
  ) {
    throw new RetentionCleanupError("Cleanup refused: live media path overlaps backup storage.");
  }

  const report = emptyReport();
  const daily = await listBackups(input.backupDir, "daily");
  const weekly = await listBackups(input.backupDir, "weekly");
  const monthly = await listBackups(input.backupDir, "monthly");
  const all = [...daily, ...weekly, ...monthly];

  const seen = new Set<string>();
  for (const backup of all) {
    if (seen.has(backup.id)) {
      report.status = "blocked";
      report.blocked.push({ target: backup.id, reason: "Duplicate backup records." });
      return report;
    }
    seen.add(backup.id);
    try {
      parseDate(backup.date);
    } catch {
      report.status = "blocked";
      report.blocked.push({ target: backup.id, reason: "Incorrect timestamp." });
      return report;
    }
    if (daysBetween(backup.date, input.now) < 0) {
      report.status = "blocked";
      report.blocked.push({ target: backup.id, reason: "Incorrect timestamp." });
      return report;
    }
  }

  const newest = latestSuccessful(daily);
  if (!newest) {
    report.status = "refused";
    report.blocked.push({ target: "cleanup", reason: "No successful backup exists." });
    return report;
  }
  if (!daily[0] || daily[0].status !== "success") {
    report.status = "refused";
    report.blocked.push({ target: daily[0]?.id ?? "daily", reason: "Cleanup refused after a failed backup." });
    return report;
  }

  const retainedDaily = daily.filter((item) => item.status === "success").slice(0, DAILY_KEEP);
  const retainedWeekly = weekly.filter((item) => item.status === "success").slice(0, WEEKLY_KEEP);
  const retainedMonthly = monthly.filter((item) => item.status === "success").slice(0, MONTHLY_KEEP);
  const retainedIds = new Set([
    ...retainedDaily.map((item) => item.id),
    ...retainedWeekly.map((item) => item.id),
    ...retainedMonthly.map((item) => item.id),
    newest.id,
  ]);

  const weeklySuccessByWeek = new Map(
    weekly.filter((item) => item.status === "success").map((item) => [isoWeekId(item.date), item]),
  );
  const monthlySuccessByMonth = new Map(
    monthly.filter((item) => item.status === "success").map((item) => [monthId(item.date), item]),
  );

  for (const backup of daily) {
    if (retainedIds.has(backup.id)) {
      report.retainedBackups.push(backup.id);
      continue;
    }
    const week = isoWeekId(backup.date);
    const month = monthId(backup.date);
    const weeklyCopy = weeklySuccessByWeek.get(week);
    const monthlyCopy = monthlySuccessByMonth.get(month);
    if (!weeklyCopy || !(await successfulCopyExists(input.backupDir, "weekly", weeklyCopy.date))) {
      report.blocked.push({ target: backup.id, reason: "Missing weekly backup." });
      report.retainedBackups.push(backup.id);
      continue;
    }
    if (!monthlyCopy || !(await successfulCopyExists(input.backupDir, "monthly", monthlyCopy.date))) {
      report.blocked.push({ target: backup.id, reason: "Missing monthly backup." });
      report.retainedBackups.push(backup.id);
      continue;
    }
    report.eligibleBackups.push(backup.id);
  }

  for (const backup of weekly) {
    if (retainedIds.has(backup.id)) report.retainedBackups.push(backup.id);
    else report.eligibleBackups.push(backup.id);
  }
  for (const backup of monthly) {
    if (retainedIds.has(backup.id)) report.retainedBackups.push(backup.id);
    else report.eligibleBackups.push(backup.id);
  }

  const retainedManifests = all.filter((backup) => retainedIds.has(backup.id) || report.retainedBackups.includes(backup.id));
  const referencedKeys = new Set(
    retainedManifests.flatMap((backup) =>
      backup.objects.filter((object) => object.state !== "deleted-from-live").map((object) => object.key),
    ),
  );
  const referencedVersions = new Set(
    retainedManifests.flatMap((backup) => backup.versions.map((version) => `version:${version.versionDate}:${version.key}`)),
  );

  const r2 = await listR2Objects(input.r2BackupDir);
  const newestObjects = new Map(newest.objects.map((object) => [object.key, object]));

  for (const key of r2.current) {
    const recorded = newestObjects.get(key);
    if (recorded?.state === "deleted-from-live") {
      const deletedAt = recorded.deletedAt ?? newest.date;
      if (daysBetween(deletedAt, input.now) > DELETED_DAYS && !referencedKeys.has(key)) {
        report.eligibleObjects.push(`deleted:${key}`);
        continue;
      }
    }
    report.retainedObjects.push(key);
  }

  for (const version of r2.versions) {
    if (daysBetween(version.date, input.now) > VERSION_DAYS && !referencedVersions.has(version.id)) {
      report.eligibleObjects.push(version.id);
    } else {
      report.retainedObjects.push(version.id);
    }
  }
  for (const item of r2.incomplete) {
    if (daysBetween(item.date, input.now) > INCOMPLETE_DAYS) report.eligibleObjects.push(item.id);
    else report.retainedObjects.push(item.id);
  }

  if (report.blocked.length > 0) report.status = "blocked";

  const progressFile = path.join(input.backupDir, "cleanup-progress.json");
  const alreadyDeleted = input.resume && (await exists(progressFile))
    ? (await readJson<{ deletedObjects: string[] }>(progressFile)).deletedObjects
    : [];
  report.deletedObjects.push(...alreadyDeleted);

  const deletions: Array<{ id: string; run: () => Promise<void> }> = [];
  for (const id of report.eligibleBackups) {
    if (alreadyDeleted.includes(id) || id === newest.id) continue;
    const [kind, date] = id.split(":") as [BackupKind, string];
    deletions.push({
      id,
      run: async () => {
        await rm(exportDir(input.backupDir, "firestore", kind, date), { recursive: true, force: true });
        await rm(exportDir(input.backupDir, "auth", kind, date), { recursive: true, force: true });
        await rm(manifestPath(input.backupDir, kind, date), { force: true });
      },
    });
  }
  for (const id of report.eligibleObjects) {
    if (alreadyDeleted.includes(id)) continue;
    if (id.startsWith("deleted:")) {
      const key = id.slice("deleted:".length);
      if (referencedKeys.has(key)) {
        report.blocked.push({ target: id, reason: "Object is referenced by a retained backup manifest." });
        continue;
      }
      deletions.push({
        id,
        run: async () => {
          await rm(path.join(input.r2BackupDir, ...key.split("/")), { force: true });
        },
      });
      continue;
    }
    if (id.startsWith("version:")) {
      const [, date, ...keyParts] = id.split(":");
      const key = keyParts.join(":");
      deletions.push({
        id,
        run: async () => {
          await rm(path.join(input.r2BackupDir, "versions", date, ...key.split("/")), { force: true });
        },
      });
      continue;
    }
    if (id.startsWith("incomplete:")) {
      const [, date, ...keyParts] = id.split(":");
      const key = keyParts.join(":");
      deletions.push({
        id,
        run: async () => {
          await rm(path.join(input.r2BackupDir, "incomplete", date, ...key.split("/")), { force: true });
        },
      });
    }
  }

  let completed = alreadyDeleted.length;
  for (const deletion of deletions) {
    await deletion.run();
    if (!report.deletedObjects.includes(deletion.id)) report.deletedObjects.push(deletion.id);
    completed += 1;
    await writeJson(progressFile, { deletedObjects: report.deletedObjects });
    if (input.interruptAfter !== undefined && completed >= input.interruptAfter) {
      report.status = "interrupted";
      const error = new RetentionCleanupInterruptedError();
      error.report = report;
      throw error;
    }
  }

  if (!(await successfulCopyExists(input.backupDir, "daily", newest.date))) {
    throw new RetentionCleanupError("Cleanup removed the newest successful backup.");
  }
  for (const key of r2.current) {
    if (newestObjects.get(key)?.state === "deleted-from-live" && report.deletedObjects.includes(`deleted:${key}`)) continue;
    if (!(await exists(path.join(input.r2BackupDir, ...key.split("/"))))) {
      throw new RetentionCleanupError("Cleanup removed a current backup object.");
    }
  }

  await writeJson(path.join(input.backupDir, "cleanup-report.json"), report);
  return report;
}

export async function writeLiveObject(liveDir: string, key: string, contents: string) {
  const file = path.join(liveDir, ...key.split("/"));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

export async function writeR2BackupObject(r2BackupDir: string, key: string, contents: string) {
  const file = path.join(r2BackupDir, ...key.split("/"));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

export async function writeR2Version(r2BackupDir: string, date: string, key: string, contents: string) {
  const file = path.join(r2BackupDir, "versions", date, ...key.split("/"));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

export async function writeR2Incomplete(r2BackupDir: string, date: string, key: string, contents: string) {
  const file = path.join(r2BackupDir, "incomplete", date, ...key.split("/"));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

export async function pathExists(target: string) {
  return exists(target);
}

export async function writeDuplicateDailyManifest(backupDir: string, date: string) {
  await writeJson(path.join(backupDir, "manifests", `${date}.duplicate.json`), {
    status: "success",
    date,
    kind: "daily",
    r2: { objects: [], versions: [] },
  });
}
