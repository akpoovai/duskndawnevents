import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  evaluateSchedule,
  notificationContainsSecret,
  readFakeOutbox,
  readMonitoringState,
  recordBackupRun,
  recordCleanupResult,
  type ComponentStatus,
} from "../../scripts/local-backup/monitoring";

const COUNTS = { firestoreDocuments: 12, authUsers: 4, r2Objects: 5 };
const OK: ComponentStatus = { firestore: "success", auth: "success", r2: "success", manifest: "success", cleanup: "skipped" };

let monitorDir = "";

function runInput(overrides: Partial<Parameters<typeof recordBackupRun>[1]> = {}) {
  return {
    kind: "daily" as const,
    date: "2026-12-19",
    startedAt: "2026-12-19T02:00:00.000Z",
    completedAt: "2026-12-19T02:00:04.000Z",
    components: OK,
    counts: COUNTS,
    ...overrides,
  };
}

beforeEach(async () => {
  monitorDir = await mkdtemp(path.join(os.tmpdir(), "dusk-backup-monitor-"));
});

afterEach(async () => {
  if (monitorDir) await rm(monitorDir, { recursive: true, force: true });
});

describe("backup monitoring and alerts", () => {
  it("notifies the owner of successful daily, weekly and monthly backups", async () => {
    for (const kind of ["daily", "weekly", "monthly"] as const) {
      const result = await recordBackupRun(monitorDir, runInput({ kind }));
      expect(result.run.status).toBe("success");
      expect(result.run.durationMs).toBe(4000);
      expect(result.run.counts).toEqual(COUNTS);
    }
    const outbox = await readFakeOutbox(monitorDir);
    expect(outbox).toHaveLength(3);
    for (const notice of outbox) {
      expect(notice.severity).toBe("info");
      expect(notice.delivered).toBe(true);
      expect(notice.message).toContain("2026-12-19");
      expect(notice.message).toContain("Duration 4000 ms");
      expect(notice.message).toContain("Firestore 12, Auth 4, R2 5");
      expect(notificationContainsSecret(notice)).toBe(false);
    }
  });

  it("alerts on Firestore, Auth, R2, object, incomplete, manifest and cleanup failures", async () => {
    const failures = [
      { error: "Firestore export failed.", components: { ...OK, firestore: "failed" as const } },
      { error: "Auth export failed.", components: { ...OK, auth: "failed" as const } },
      { error: "R2 copy failed.", components: { ...OK, r2: "failed" as const } },
      { error: "Backup object is missing or corrupted.", components: { ...OK, r2: "failed" as const } },
      { error: "Manifest verification failed.", components: { ...OK, manifest: "failed" as const } },
    ];
    for (const [index, failure] of failures.entries()) {
      const result = await recordBackupRun(monitorDir, runInput({
        date: `2026-12-${String(10 + index).padStart(2, "0")}`,
        error: failure.error,
        components: failure.components,
      }));
      expect(result.run.status).toBe("failed");
    }
    const incomplete = await recordBackupRun(monitorDir, runInput({ date: "2026-12-16", incomplete: true }));
    expect(incomplete.run.status).toBe("incomplete");
    await recordCleanupResult(monitorDir, { date: "2026-12-19", ok: false, error: "Retention cleanup failed." });

    const outbox = await readFakeOutbox(monitorDir);
    expect(outbox.every((notice) => notice.severity === "critical")).toBe(true);
    expect(outbox.map((notice) => notice.message)).toEqual(expect.arrayContaining([
      "daily backup 2026-12-10 failed: Firestore export failed.",
      "daily backup 2026-12-11 failed: Auth export failed.",
      "daily backup 2026-12-12 failed: R2 copy failed.",
      "daily backup 2026-12-13 failed: Backup object is missing or corrupted.",
      "daily backup 2026-12-14 failed: Manifest verification failed.",
      "daily backup 2026-12-16 failed: Backup is incomplete.",
      "Retention cleanup 2026-12-19 failed: Retention cleanup failed.",
    ]));
    expect(outbox.every((notice) => !notificationContainsSecret(notice))).toBe(true);
  });

  it("deduplicates the same failure and does not mark a backup successful if alert delivery fails", async () => {
    await recordBackupRun(monitorDir, runInput({
      error: "Firestore export failed.",
      components: { ...OK, firestore: "failed" },
    }));
    await recordBackupRun(monitorDir, runInput({
      startedAt: "2026-12-19T02:10:00.000Z",
      completedAt: "2026-12-19T02:10:03.000Z",
      error: "Firestore export failed.",
      components: { ...OK, firestore: "failed" },
    }));
    expect(await readFakeOutbox(monitorDir)).toHaveLength(1);

    const undelivered = await recordBackupRun(monitorDir, runInput({
      date: "2026-12-20",
      startedAt: "2026-12-20T02:00:00.000Z",
      completedAt: "2026-12-20T02:00:05.000Z",
      deliveryOk: false,
    }));
    expect(undelivered.run.status).toBe("failed");
    expect(undelivered.run.error).toBe("Alert delivery failed.");
    expect((await readMonitoringState(monitorDir)).lastSuccessful).toBeNull();
    expect((await readFakeOutbox(monitorDir)).some((notice) => notice.delivered === false)).toBe(true);
  });

  it("records a failed backup, then a successful retry, and preserves the last successful status", async () => {
    await recordBackupRun(monitorDir, runInput({
      date: "2026-12-18",
      startedAt: "2026-12-18T02:00:00.000Z",
      completedAt: "2026-12-18T02:00:02.000Z",
    }));
    await recordBackupRun(monitorDir, runInput({
      error: "R2 copy failed.",
      components: { ...OK, r2: "failed" },
    }));
    const retry = await recordBackupRun(monitorDir, runInput({
      startedAt: "2026-12-19T02:15:00.000Z",
      completedAt: "2026-12-19T02:15:06.000Z",
    }));
    const state = await readMonitoringState(monitorDir);
    expect(retry.run.status).toBe("success");
    expect(state.lastSuccessful?.date).toBe("2026-12-19");
    expect(state.lastSuccessful?.status).toBe("success");
    expect(state.runs.map((run) => run.status)).toEqual(["success", "failed", "success"]);
    const outbox = await readFakeOutbox(monitorDir);
    expect(outbox.some((notice) => notice.dedupeKey === "failure:daily:2026-12-19:R2 copy failed.")).toBe(true);
    expect(outbox.some((notice) => notice.dedupeKey === "success:daily:2026-12-19")).toBe(true);
  });

  it("records run timing and identifies backups that missed the expected schedule", async () => {
    await recordBackupRun(monitorDir, runInput({
      date: "2026-12-17",
      startedAt: "2026-12-17T02:00:00.000Z",
      completedAt: "2026-12-17T02:00:03.000Z",
    }));
    const state = await evaluateSchedule(monitorDir, "2026-12-19");
    const run = state.runs[0];
    expect(run.startedAt).toBe("2026-12-17T02:00:00.000Z");
    expect(run.completedAt).toBe("2026-12-17T02:00:03.000Z");
    expect(run.durationMs).toBe(3000);
    expect(run.components).toEqual(OK);
    expect(state.lastSuccessful?.date).toBe("2026-12-17");
    expect(state.overdue.map((item) => item.kind).sort()).toEqual(["daily", "monthly", "weekly"]);
  });
});
