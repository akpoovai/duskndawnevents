import { mkdtemp, rm, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAdminApp } from "../../app/lib/firebase-runtime";
import {
  AuthBackupError,
  clearRestoreProject,
  exportAuthBackup,
  inspectAuthBackup,
  readRestoredAuthUser,
  readRestoredUserDocument,
  restoreAuthBackup,
  restoreEmulatorReady,
  restoredAuthUserExists,
  restoredHashesMatchBackup,
  signInRestoredUser,
  sourceHashParameters,
} from "../../scripts/local-backup/auth-restore";
import { assertIsolatedTarget, createPortalUser, deletePortalUser } from "../support/isolated";

const PASSWORD = "test-only-password";
const stamp = `ar${Date.now()}`;

type Sample = {
  ownerId: string;
  staffId: string;
  clientId: string;
  inactiveId: string;
  ownerEmail: string;
  staffEmail: string;
  clientEmail: string;
  inactiveEmail: string;
};

let backupDir = "";
let sample: Sample;
const createdUsers: string[] = [];

function db() {
  assertIsolatedTarget();
  return getFirestore(createAdminApp());
}

function auth() {
  assertIsolatedTarget();
  return getAuth(createAdminApp());
}

function sampleUids(current: Sample) {
  return [current.ownerId, current.staffId, current.clientId, current.inactiveId];
}

async function seedSample(): Promise<Sample> {
  const ownerEmail = `auth-restore-owner-${stamp}@dusk-dawn-test.example`;
  const staffEmail = `auth-restore-staff-${stamp}@dusk-dawn-test.example`;
  const clientEmail = `auth-restore-client-${stamp}@dusk-dawn-test.example`;
  const inactiveEmail = `auth-restore-inactive-${stamp}@dusk-dawn-test.example`;
  const ownerId = await createPortalUser({ email: ownerEmail, role: "owner", name: "Restore Owner" });
  const staffId = await createPortalUser({ email: staffEmail, role: "staff", name: "Restore Staff" });
  const clientId = await createPortalUser({ email: clientEmail, role: "client", name: "Restore Client" });
  const inactiveId = await createPortalUser({ email: inactiveEmail, role: "client", name: "Restore Inactive" });
  createdUsers.push(ownerId, staffId, clientId, inactiveId);
  await db().collection("users").doc(inactiveId).set({ status: "inactive" }, { merge: true });
  await db().collection("clients").doc(inactiveId).set({ status: "inactive" }, { merge: true });
  await auth().updateUser(inactiveId, { disabled: true });
  return { ownerId, staffId, clientId, inactiveId, ownerEmail, staffEmail, clientEmail, inactiveEmail };
}

beforeEach(async () => {
  assertIsolatedTarget();
  if (!(await restoreEmulatorReady())) {
    throw new Error("The isolated restore Auth and Firestore emulators are not reachable.");
  }
  backupDir = await mkdtemp(path.join(os.tmpdir(), "dusk-auth-restore-"));
  sample = await seedSample();
  await clearRestoreProject(sampleUids(sample));
});

afterEach(async () => {
  if (sample) await clearRestoreProject(sampleUids(sample));
  await Promise.all(createdUsers.splice(0).map((uid) => deletePortalUser(uid)));
  if (backupDir) await rm(backupDir, { recursive: true, force: true });
});

describe("firebase authentication backup and recovery", () => {
  it("creates isolated Owner, Staff and Client accounts, including one inactive client", async () => {
    expect((await auth().getUser(sample.ownerId)).email).toBe(sample.ownerEmail);
    expect((await auth().getUser(sample.staffId)).email).toBe(sample.staffEmail);
    expect((await auth().getUser(sample.clientId)).email).toBe(sample.clientEmail);
    expect((await auth().getUser(sample.inactiveId)).disabled).toBe(true);
    expect((await db().collection("users").doc(sample.ownerId).get()).data()?.role).toBe("owner");
    expect((await db().collection("users").doc(sample.staffId).get()).data()?.role).toBe("staff");
    expect((await db().collection("users").doc(sample.clientId).get()).data()?.role).toBe("client");
    expect((await db().collection("users").doc(sample.inactiveId).get()).data()?.status).toBe("inactive");
  });

  it("exports Auth users with password hashes, salts, original UIDs and disabled status", async () => {
    const exported = await exportAuthBackup(sampleUids(sample), backupDir);
    const inspected = await inspectAuthBackup(backupDir);
    expect(exported.userCount).toBe(4);
    expect(exported.hashCount).toBe(4);
    expect(exported.disabledCount).toBe(1);
    expect(exported.roles).toMatchObject({ owner: 1, staff: 1, client: 2 });
    expect(inspected.hashCount).toBe(4);
    expect(inspected.users.find((user) => user.uid === sample.ownerId)).toMatchObject({
      disabled: false,
      role: "owner",
      status: "active",
      hasPasswordHash: true,
      hasPasswordSalt: true,
    });
    expect(inspected.users.find((user) => user.uid === sample.inactiveId)).toMatchObject({
      disabled: true,
      role: "client",
      status: "inactive",
      hasPasswordHash: true,
      hasPasswordSalt: true,
    });
    expect(inspected.users.map((user) => user.uid).sort()).toEqual(sampleUids(sample).slice().sort());
  });

  it("securely preserves the source password-hash parameters", async () => {
    await exportAuthBackup(sampleUids(sample), backupDir);
    const inspected = await inspectAuthBackup(backupDir);
    expect(inspected.hashParametersPresent).toBe(true);
    expect(inspected.hashAlgorithm).toBe(sourceHashParameters().algorithm);
    expect(inspected.usersFileMode).toBe(0o600);
    expect(inspected.hashFileMode).toBe(0o600);
  });

  it("restores accounts into a separate isolated project with matching UIDs, hashes and Firestore users", async () => {
    await exportAuthBackup(sampleUids(sample), backupDir);
    const restored = await restoreAuthBackup(backupDir);
    expect(restored.restoredCount).toBe(4);
    expect(await restoredHashesMatchBackup(backupDir)).toBe(true);

    for (const [uid, role, status] of [
      [sample.ownerId, "owner", "active"],
      [sample.staffId, "staff", "active"],
      [sample.clientId, "client", "active"],
      [sample.inactiveId, "client", "inactive"],
    ] as const) {
      const authUser = await readRestoredAuthUser(uid);
      const profile = await readRestoredUserDocument(uid);
      expect(authUser.uid).toBe(uid);
      expect(authUser.hasPasswordHash).toBe(true);
      expect(authUser.hasPasswordSalt).toBe(true);
      expect(profile.uid).toBe(authUser.uid);
      expect(profile.role).toBe(role);
      expect(profile.status).toBe(status);
    }
  });

  it("lets restored Owner, Staff and Client accounts sign in with the original test passwords", async () => {
    await exportAuthBackup(sampleUids(sample), backupDir);
    await restoreAuthBackup(backupDir);

    const owner = await signInRestoredUser(sample.ownerEmail, PASSWORD);
    const staff = await signInRestoredUser(sample.staffEmail, PASSWORD);
    const client = await signInRestoredUser(sample.clientEmail, PASSWORD);
    expect(owner).toMatchObject({ ok: true, uid: sample.ownerId });
    expect(staff).toMatchObject({ ok: true, uid: sample.staffId });
    expect(client).toMatchObject({ ok: true, uid: sample.clientId });
  });

  it("keeps restored inactive accounts disabled", async () => {
    await exportAuthBackup(sampleUids(sample), backupDir);
    await restoreAuthBackup(backupDir);
    const inactive = await readRestoredAuthUser(sample.inactiveId);
    expect(inactive.disabled).toBe(true);
    const login = await signInRestoredUser(sample.inactiveEmail, PASSWORD);
    expect(login.ok).toBe(false);
    expect(login.disabled).toBe(true);
    expect((await readRestoredUserDocument(sample.inactiveId)).status).toBe("inactive");
  });

  it("detects missing or incorrect hash parameters and does not restore accounts", async () => {
    await exportAuthBackup(sampleUids(sample), backupDir);
    await unlink(path.join(backupDir, "auth", "hash-parameters.json"));
    await expect(restoreAuthBackup(backupDir)).rejects.toBeInstanceOf(AuthBackupError);
    await expect(restoreAuthBackup(backupDir)).rejects.toThrow("Password-hash parameters are missing.");
    expect(await restoredAuthUserExists(sample.ownerId)).toBe(false);

    await exportAuthBackup(sampleUids(sample), backupDir);
    await expect(
      restoreAuthBackup(backupDir, { algorithm: "SCRYPT", sourceProjectId: "dusk-dawn-test" }),
    ).rejects.toThrow("Password-hash parameters are incorrect.");
    await expect(
      restoreAuthBackup(backupDir, { algorithm: sourceHashParameters().algorithm, sourceProjectId: "wrong-project" }),
    ).rejects.toThrow("Password-hash parameters are incorrect.");
    expect(await restoredAuthUserExists(sample.ownerId)).toBe(false);
    expect(await restoredAuthUserExists(sample.staffId)).toBe(false);
    expect(await restoredAuthUserExists(sample.clientId)).toBe(false);
    expect(await restoredAuthUserExists(sample.inactiveId)).toBe(false);
  });
});
