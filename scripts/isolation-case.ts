import { getApps as adminApps } from "firebase-admin/app";
import { S3Client } from "@aws-sdk/client-s3";
import { getApps as clientApps } from "firebase/app";
import { createAdminApp } from "../app/lib/firebase-runtime";
import { getClientAuth } from "../app/lib/firebase";
import { getR2Client, r2IsDisabled } from "../app/lib/r2";

const name = process.argv[2] ?? "";

function adminCount() {
  return adminApps().length;
}

function fail(reason: string): never {
  console.log(`RESULT fail ${reason}`);
  process.exit(1);
}

async function expectRefusal(run: () => Promise<unknown> | unknown) {
  try {
    await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.startsWith("Refusing to start:") && !message.startsWith("Missing Firebase")) {
      fail("unexpected-error");
    }
    if (adminCount() !== 0 || clientApps().length !== 0) fail("initialized-before-refusal");
    console.log("RESULT pass refused");
    return;
  }
  fail("did-not-refuse");
}

if (name === "import-only") {
  await import("../app/lib/firebase-admin");
  await import("../app/lib/firebase");
  await import("../app/lib/r2");
  if (adminCount() !== 0 || clientApps().length !== 0) fail("import-initialized");
  console.log("RESULT pass import-only adminApps=0 clientApps=0");
} else if (name === "safe") {
  const app = createAdminApp();
  const credential = app.options.credential as { constructor: { name: string }; clientEmail?: string; projectId?: string; privateKey?: string } | undefined;
  if (app.options.projectId !== "dusk-dawn-test") fail("admin-app");
  if (!credential || credential.constructor.name !== "ServiceAccountCredential") fail("admin-app");
  if (credential.clientEmail !== "test-only@dusk-dawn-test.example" || credential.projectId !== "dusk-dawn-test") fail("admin-app");
  if (!credential.privateKey || credential.privateKey === process.env.FIREBASE_PRIVATE_KEY) fail("admin-app");
  const auth = getClientAuth() as { emulatorConfig?: { host?: string } | null };
  if (clientApps()[0]?.options.projectId !== "dusk-dawn-test") fail("client-project");
  if (auth.emulatorConfig?.host !== "127.0.0.1") fail("client-emulator");
  const r2 = getR2Client();
  if (r2 instanceof S3Client || !r2IsDisabled()) fail("r2-client");
  try {
    await (r2 as { send: () => Promise<unknown> }).send();
    fail("r2-send");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message !== "R2 is disabled in the test environment.") fail("r2-message");
  }
  console.log("RESULT pass project=dusk-dawn-test credential=ServiceAccountCredential r2=disabled clientEmulator=127.0.0.1");
} else if (name === "missing-production") {
  await expectRefusal(() => createAdminApp());
} else {
  await expectRefusal(() => createAdminApp());
}
