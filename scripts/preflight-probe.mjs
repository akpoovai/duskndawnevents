import { S3Client } from "@aws-sdk/client-s3";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createAdminApp } from "../app/lib/firebase-runtime.ts";
import { getR2Client, r2IsDisabled } from "../app/lib/r2.ts";

const baseUrl = "http://127.0.0.1:3100";
if (new URL(baseUrl).port === "3000" || process.env.PORT !== "3100") {
  console.error("Refusing to start: tests must not use port 3000.");
  process.exit(1);
}
if (process.env.FIREBASE_PROJECT_ID !== "dusk-dawn-test" || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "dusk-dawn-test") {
  console.error("Refusing to start: the test project id is not dusk-dawn-test.");
  process.exit(1);
}
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") {
  console.error("Refusing to start: Firebase is not pointed at the local emulators.");
  process.exit(1);
}
if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
  console.error("Refusing to start: live credentials are present.");
  process.exit(1);
}

const app = createAdminApp();
const credential = app.options.credential;
if (app.options.projectId !== "dusk-dawn-test" || credential?.constructor.name !== "ServiceAccountCredential") {
  console.error("Refusing to start: Firebase Admin is not using the isolated test app.");
  process.exit(1);
}
if (credential.clientEmail !== "test-only@dusk-dawn-test.example" || credential.privateKey === process.env.FIREBASE_PRIVATE_KEY) {
  console.error("Refusing to start: Firebase Admin is not using a generated test credential.");
  process.exit(1);
}

const r2 = getR2Client();
if (r2 instanceof S3Client || !r2IsDisabled()) {
  console.error("Refusing to start: an S3 client was created.");
  process.exit(1);
}

const auth = getAuth(app);
const db = getFirestore(app);
const email = `preflight-${Date.now()}@dusk-dawn-test.example`;
const user = await auth.createUser({ email, password: "test-only-password" });
await db.collection("users").doc(user.uid).set({ role: "staff", status: "active", name: "Preflight", email });
try {
  const custom = await auth.createCustomToken(user.uid);
  const exchanged = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=test-only-api-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    },
  );
  if (!exchanged.ok) {
    console.error("Refusing to start: the Auth emulator did not issue a test token.");
    process.exit(1);
  }
  const { idToken } = await exchanged.json();
  const response = await fetch(`${baseUrl}/api/admin/clients`, {
    headers: { authorization: `Bearer ${idToken}` },
  });
  if (response.status !== 200) {
    console.error(`Refusing to start: the test server rejected an emulator token with status ${response.status}.`);
    process.exit(1);
  }
} finally {
  await db.collection("users").doc(user.uid).delete().catch(() => undefined);
  await auth.deleteUser(user.uid).catch(() => undefined);
}

console.log("Probe passed. The server on port 3100 accepted an Auth emulator token for dusk-dawn-test, and R2 did not create an S3 client.");
