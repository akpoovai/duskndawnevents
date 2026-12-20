import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  RetentionCleanupInterruptedError,
  pathExists,
  planAndRunCleanup,
  writeDuplicateDailyManifest,
  writeLiveObject,
  writeR2BackupObject,
  writeR2Incomplete,
  writeR2Version,
  writeSimulatedBackup,
} from "../../scripts/local-backup/retention-cleanup";

const NOW = "2026-12-19";
const PHOTO = "events/event-ret/originals/photo.jpg";
const VIDEO = "events/event-ret/originals/video.mp4";
const DELETED = "events/event-ret/originals/deleted.jpg";
const REFERENCED_DELETED = "events/event-ret/originals/kept-deleted.jpg";

let workDir = "";
let backupDir = "";
let r2BackupDir = "";
let liveDir = "";

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function seedRetentionSet(options?: { skipWeeklyFor?: string; omitWeekly?: boolean; skipMonthlyFor?: string; failedLatest?: boolean }) {
  for (let index = 0; index < 16; index += 1) {
    const date = shiftDate(NOW, -index);
    const status = options?.failedLatest && index === 0 ? "failed" : "success";
    await writeSimulatedBackup(backupDir, "daily", date, status, [
      { key: PHOTO, state: "current" },
      { key: VIDEO, state: "current" },
    ]);
  }

  if (!options?.omitWeekly) {
    for (let index = 0; index < 10; index += 1) {
      const date = shiftDate(NOW, -(index * 7));
      if (options?.skipWeeklyFor && date === options.skipWeeklyFor) continue;
      await writeSimulatedBackup(backupDir, "weekly", date, "success", [{ key: PHOTO, state: "current" }]);
    }
  }

  for (let index = 0; index < 8; index += 1) {
    const date = shiftDate("2026-12-01", -(index * 30));
    if (options?.skipMonthlyFor && date.startsWith(options.skipMonthlyFor)) continue;
    await writeSimulatedBackup(backupDir, "monthly", date, "success", [{ key: PHOTO, state: "current" }]);
  }

  await writeLiveObject(liveDir, PHOTO, "live-photo");
  await writeR2BackupObject(r2BackupDir, PHOTO, "backup-photo");
  await writeR2BackupObject(r2BackupDir, VIDEO, "backup-video");
  await writeR2BackupObject(r2BackupDir, DELETED, "deleted-photo");
  await writeR2BackupObject(r2BackupDir, REFERENCED_DELETED, "kept-deleted-photo");
  await writeR2Version(r2BackupDir, "2026-11-01", PHOTO, "old-version");
  await writeR2Version(r2BackupDir, "2026-12-10", PHOTO, "recent-version");
  await writeR2Incomplete(r2BackupDir, "2026-12-10", PHOTO, "stale-incomplete");
  await writeR2Incomplete(r2BackupDir, NOW, VIDEO, "fresh-incomplete");
}

beforeEach(async () => {
  workDir = await mkdtemp(path.join(os.tmpdir(), "dusk-retention-"));
  backupDir = path.join(workDir, "backup");
  r2BackupDir = path.join(workDir, "r2-backup");
  liveDir = path.join(workDir, "live");
});

afterEach(async () => {
  if (workDir) await rm(workDir, { recursive: true, force: true });
});

describe("backup retention and cleanup", () => {
  it("keeps 14 daily, 8 weekly and 6 monthly backups and identifies older copies", async () => {
    await seedRetentionSet();
    await writeSimulatedBackup(backupDir, "daily", NOW, "success", [
      { key: PHOTO, state: "current" },
      { key: VIDEO, state: "current" },
      { key: DELETED, state: "deleted-from-live", deletedAt: "2026-09-01" },
      { key: REFERENCED_DELETED, state: "deleted-from-live", deletedAt: "2026-09-01" },
    ]);
    await writeSimulatedBackup(backupDir, "weekly", NOW, "success", [
      { key: REFERENCED_DELETED, state: "deleted-from-live", deletedAt: "2026-09-01" },
    ]);

    const report = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW });
    expect(report.retainedBackups.filter((id) => id.startsWith("daily:")).length).toBe(14);
    expect(report.retainedBackups.filter((id) => id.startsWith("weekly:")).length).toBe(8);
    expect(report.retainedBackups.filter((id) => id.startsWith("monthly:")).length).toBe(6);
    expect(report.eligibleBackups.some((id) => id.startsWith("daily:"))).toBe(true);
    expect(report.eligibleBackups.filter((id) => id.startsWith("weekly:")).length).toBe(2);
    expect(report.eligibleBackups.filter((id) => id.startsWith("monthly:")).length).toBe(2);
    expect(report.retainedBackups).toContain(`daily:${NOW}`);
    expect(await pathExists(path.join(backupDir, "manifests", `${NOW}.json`))).toBe(true);
    expect(report.status).toBe("success");
  });

  it("applies R2 retention, preserves current objects, and writes a cleanup report", async () => {
    await seedRetentionSet();
    await writeSimulatedBackup(backupDir, "daily", NOW, "success", [
      { key: PHOTO, state: "current" },
      { key: VIDEO, state: "current" },
      { key: DELETED, state: "deleted-from-live", deletedAt: "2026-09-01" },
      { key: REFERENCED_DELETED, state: "deleted-from-live", deletedAt: "2026-09-01" },
    ]);
    await writeSimulatedBackup(backupDir, "weekly", NOW, "success", [
      { key: REFERENCED_DELETED, state: "current" },
    ]);

    const report = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW });
    expect(report.eligibleObjects).toContain(`version:2026-11-01:${PHOTO}`);
    expect(report.retainedObjects).toContain(`version:2026-12-10:${PHOTO}`);
    expect(report.eligibleObjects).toContain(`incomplete:2026-12-10:${PHOTO}`);
    expect(report.retainedObjects).toContain(`incomplete:${NOW}:${VIDEO}`);
    expect(report.eligibleObjects).toContain(`deleted:${DELETED}`);
    expect(report.retainedObjects).toContain(REFERENCED_DELETED);
    expect(report.retainedObjects).toContain(PHOTO);
    expect(report.retainedObjects).toContain(VIDEO);
    expect(report.deletedObjects).toContain(`deleted:${DELETED}`);
    expect(await pathExists(path.join(r2BackupDir, ...PHOTO.split("/")))).toBe(true);
    expect(await pathExists(path.join(r2BackupDir, ...DELETED.split("/")))).toBe(false);
    expect(await pathExists(path.join(r2BackupDir, ...REFERENCED_DELETED.split("/")))).toBe(true);
    expect(await pathExists(path.join(liveDir, ...PHOTO.split("/")))).toBe(true);
    expect(report.blocked).toEqual([]);
    expect(await pathExists(path.join(backupDir, "cleanup-report.json"))).toBe(true);
  });

  it("refuses cleanup after a failed backup and never deletes live media", async () => {
    await seedRetentionSet({ failedLatest: true });
    const report = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW });
    expect(report.status).toBe("refused");
    expect(report.blocked[0]?.reason).toBe("Cleanup refused after a failed backup.");
    expect(report.deletedObjects).toEqual([]);
    expect(await pathExists(path.join(liveDir, ...PHOTO.split("/")))).toBe(true);
    expect(await pathExists(path.join(r2BackupDir, ...PHOTO.split("/")))).toBe(true);
    expect(await pathExists(path.join(backupDir, "manifests", `${NOW}.json`))).toBe(true);
  });

  it("blocks deletion when a weekly or monthly backup is missing", async () => {
    const oldDaily = shiftDate(NOW, -15);
    await seedRetentionSet({ omitWeekly: true });
    const missingWeekly = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW });
    expect(missingWeekly.status).toBe("blocked");
    expect(missingWeekly.blocked.some((item) => item.reason === "Missing weekly backup.")).toBe(true);
    expect(await pathExists(path.join(backupDir, "manifests", `${oldDaily}.json`))).toBe(true);

    await rm(workDir, { recursive: true, force: true });
    workDir = await mkdtemp(path.join(os.tmpdir(), "dusk-retention-"));
    backupDir = path.join(workDir, "backup");
    r2BackupDir = path.join(workDir, "r2-backup");
    liveDir = path.join(workDir, "live");
    await seedRetentionSet({ skipMonthlyFor: "2026-12" });
    const missingMonthly = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW });
    expect(missingMonthly.status).toBe("blocked");
    expect(missingMonthly.blocked.some((item) => item.reason === "Missing monthly backup.")).toBe(true);
    expect(await pathExists(path.join(backupDir, "manifests", `${oldDaily}.json`))).toBe(true);
  });

  it("retries interrupted cleanup safely and blocks incorrect timestamps and duplicate records", async () => {
    await seedRetentionSet();
    await expect(
      planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW, interruptAfter: 1 }),
    ).rejects.toBeInstanceOf(RetentionCleanupInterruptedError);
    expect(await pathExists(path.join(backupDir, "manifests", `${NOW}.json`))).toBe(true);
    expect(await pathExists(path.join(liveDir, ...PHOTO.split("/")))).toBe(true);

    const resumed = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW, resume: true });
    expect(resumed.status).toBe("success");
    expect(await pathExists(path.join(backupDir, "manifests", `${NOW}.json`))).toBe(true);
    const retried = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW, resume: true });
    expect(retried.deletedObjects.length).toBeGreaterThan(0);
    expect(await pathExists(path.join(backupDir, "manifests", `${NOW}.json`))).toBe(true);

    const badTime = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: "2026-13-40" });
    expect(badTime.status).toBe("blocked");
    expect(badTime.blocked[0]?.reason).toBe("Incorrect timestamp.");

    await writeDuplicateDailyManifest(backupDir, NOW);
    const duplicate = await planAndRunCleanup({ backupDir, r2BackupDir, liveDir, now: NOW });
    expect(duplicate.status).toBe("blocked");
    expect(duplicate.blocked[0]?.reason).toBe("Duplicate backup records.");
    expect(await pathExists(path.join(liveDir, ...PHOTO.split("/")))).toBe(true);
  });
});
