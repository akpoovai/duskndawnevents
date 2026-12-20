import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SECRET_PATTERN = /(password|passwd|hash|salt|api[_-]?key|secret|private[_-]?key|signed[_-]?url|credential|bearer\s+[a-z0-9._-]+)/i;

export type BackupKind = "daily" | "weekly" | "monthly";
export type ComponentName = "firestore" | "auth" | "r2" | "manifest" | "cleanup";
export type BackupRunStatus = "success" | "failed" | "incomplete";

export type ComponentStatus = Record<ComponentName, "success" | "failed" | "skipped">;

export type BackupCounts = {
  firestoreDocuments: number;
  authUsers: number;
  r2Objects: number;
};

export type BackupRunRecord = {
  id: string;
  kind: BackupKind;
  date: string;
  status: BackupRunStatus;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  components: ComponentStatus;
  counts: BackupCounts;
  error: string;
};

export type OwnerNotification = {
  id: string;
  dedupeKey: string;
  severity: "info" | "critical";
  title: string;
  message: string;
  delivered: boolean;
  createdAt: string;
};

export type MonitoringState = {
  lastSuccessful: BackupRunRecord | null;
  runs: BackupRunRecord[];
  notifications: OwnerNotification[];
  overdue: Array<{ kind: BackupKind; lastRunDate: string | null; expectedBy: string }>;
};

export class BackupMonitoringError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupMonitoringError";
  }
}

export function assertMonitoringIsolation() {
  if (process.env.PORT === "3000") {
    throw new BackupMonitoringError("Refusing backup monitoring: port 3000 must not be used.");
  }
  if (process.env.FIREBASE_PROJECT_ID !== "dusk-dawn-test" || process.env.R2_BUCKET_NAME !== "dusk-dawn-test-disabled") {
    throw new BackupMonitoringError("Refusing backup monitoring: isolated test settings are missing.");
  }
  if (process.env.R2_ENDPOINT !== "http://127.0.0.1:0" || process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080") {
    throw new BackupMonitoringError("Refusing backup monitoring: emulators or mocked storage are not local.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
    throw new BackupMonitoringError("Refusing backup monitoring: live credentials are present.");
  }
}

function stateFile(monitorDir: string) {
  return path.join(monitorDir, "monitoring-state.json");
}

function outboxFile(monitorDir: string) {
  return path.join(monitorDir, "fake-outbox.json");
}

async function readState(monitorDir: string): Promise<MonitoringState> {
  try {
    return JSON.parse(await readFile(stateFile(monitorDir), "utf8")) as MonitoringState;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { lastSuccessful: null, runs: [], notifications: [], overdue: [] };
  }
}

async function writeState(monitorDir: string, state: MonitoringState) {
  await mkdir(monitorDir, { recursive: true });
  await writeFile(stateFile(monitorDir), `${JSON.stringify(state, null, 2)}\n`);
  await writeFile(outboxFile(monitorDir), `${JSON.stringify(state.notifications, null, 2)}\n`);
}

function assertSafeText(value: string) {
  if (SECRET_PATTERN.test(value)) {
    throw new BackupMonitoringError("Notification text contained a forbidden secret.");
  }
}

function durationMs(startedAt: string, completedAt: string) {
  return Math.max(0, Date.parse(completedAt) - Date.parse(startedAt));
}

function successMessage(run: BackupRunRecord) {
  return [
    `${run.kind} backup ${run.date} succeeded.`,
    `Duration ${run.durationMs} ms.`,
    `Verified counts: Firestore ${run.counts.firestoreDocuments}, Auth ${run.counts.authUsers}, R2 ${run.counts.r2Objects}.`,
  ].join(" ");
}

function failureMessage(run: BackupRunRecord) {
  return `${run.kind} backup ${run.date} failed: ${run.error}`;
}

async function deliver(
  state: MonitoringState,
  notification: Omit<OwnerNotification, "delivered">,
  deliveryOk: boolean,
) {
  assertSafeText(notification.title);
  assertSafeText(notification.message);
  if (state.notifications.some((item) => item.dedupeKey === notification.dedupeKey && item.delivered)) {
    return state.notifications.find((item) => item.dedupeKey === notification.dedupeKey)!;
  }
  const recorded: OwnerNotification = { ...notification, delivered: deliveryOk };
  state.notifications = [...state.notifications.filter((item) => item.dedupeKey !== notification.dedupeKey), recorded];
  return recorded;
}

export async function recordBackupRun(
  monitorDir: string,
  input: {
    kind: BackupKind;
    date: string;
    startedAt: string;
    completedAt: string;
    components: ComponentStatus;
    counts: BackupCounts;
    error?: string;
    incomplete?: boolean;
    deliveryOk?: boolean;
  },
) {
  assertMonitoringIsolation();
  if (!DATE_PATTERN.test(input.date)) throw new BackupMonitoringError("Backup date must be YYYY-MM-DD.");

  const state = await readState(monitorDir);
  const failedComponent = (Object.entries(input.components) as Array<[ComponentName, ComponentStatus[ComponentName]]>)
    .find(([, status]) => status === "failed");
  const status: BackupRunStatus = input.incomplete
    ? "incomplete"
    : failedComponent || input.error
      ? "failed"
      : "success";

  const run: BackupRunRecord = {
    id: `${input.kind}:${input.date}:${input.startedAt}`,
    kind: input.kind,
    date: input.date,
    status,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    durationMs: durationMs(input.startedAt, input.completedAt),
    components: input.components,
    counts: input.counts,
    error: input.error ?? (failedComponent ? `${failedComponent[0]} ${failedComponent[1]}` : input.incomplete ? "Backup is incomplete." : ""),
  };

  if (run.error) assertSafeText(run.error);
  state.runs.push(run);

  const deliveryOk = input.deliveryOk !== false;
  if (status === "success") {
    await deliver(state, {
      id: `notice:${run.id}`,
      dedupeKey: `success:${run.kind}:${run.date}`,
      severity: "info",
      title: `Backup succeeded: ${run.kind} ${run.date}`,
      message: successMessage(run),
      createdAt: run.completedAt,
    }, deliveryOk);
    if (deliveryOk) state.lastSuccessful = run;
    else {
      run.status = "failed";
      run.error = "Alert delivery failed.";
      state.lastSuccessful = state.lastSuccessful;
    }
  } else {
    await deliver(state, {
      id: `notice:${run.id}`,
      dedupeKey: `failure:${run.kind}:${run.date}:${run.error}`,
      severity: "critical",
      title: `Backup failed: ${run.kind} ${run.date}`,
      message: failureMessage(run),
      createdAt: run.completedAt,
    }, deliveryOk);
  }

  await writeState(monitorDir, state);
  return { run: state.runs.at(-1)!, state };
}

export async function recordCleanupResult(
  monitorDir: string,
  input: { date: string; ok: boolean; error?: string; deliveryOk?: boolean },
) {
  assertMonitoringIsolation();
  const state = await readState(monitorDir);
  const deliveryOk = input.deliveryOk !== false;
  if (input.ok) {
    await deliver(state, {
      id: `notice:cleanup:${input.date}`,
      dedupeKey: `cleanup-success:${input.date}`,
      severity: "info",
      title: `Retention cleanup succeeded: ${input.date}`,
      message: `Retention cleanup ${input.date} completed without removing the newest successful backup.`,
      createdAt: `${input.date}T03:00:00.000Z`,
    }, deliveryOk);
  } else {
    const error = input.error ?? "Retention cleanup failed.";
    assertSafeText(error);
    await deliver(state, {
      id: `notice:cleanup:${input.date}`,
      dedupeKey: `cleanup-failure:${input.date}:${error}`,
      severity: "critical",
      title: `Retention cleanup failed: ${input.date}`,
      message: `Retention cleanup ${input.date} failed: ${error}`,
      createdAt: `${input.date}T03:00:00.000Z`,
    }, deliveryOk);
  }
  await writeState(monitorDir, state);
  return readState(monitorDir);
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export async function evaluateSchedule(monitorDir: string, now: string) {
  assertMonitoringIsolation();
  if (!DATE_PATTERN.test(now)) throw new BackupMonitoringError("Schedule date must be YYYY-MM-DD.");
  const state = await readState(monitorDir);
  const expected: Record<BackupKind, number> = { daily: 1, weekly: 7, monthly: 31 };
  const overdue: MonitoringState["overdue"] = [];
  for (const kind of ["daily", "weekly", "monthly"] as BackupKind[]) {
    const last = [...state.runs].reverse().find((run) => run.kind === kind && run.status === "success");
    const expectedBy = last ? addDays(last.date, expected[kind]) : now;
    if (!last || expectedBy < now) {
      overdue.push({ kind, lastRunDate: last?.date ?? null, expectedBy });
    }
  }
  state.overdue = overdue;
  await writeState(monitorDir, state);
  return state;
}

export async function readMonitoringState(monitorDir: string) {
  assertMonitoringIsolation();
  return readState(monitorDir);
}

export async function readFakeOutbox(monitorDir: string) {
  assertMonitoringIsolation();
  try {
    return JSON.parse(await readFile(outboxFile(monitorDir), "utf8")) as OwnerNotification[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function notificationContainsSecret(notification: OwnerNotification) {
  return SECRET_PATTERN.test(`${notification.title} ${notification.message}`);
}
