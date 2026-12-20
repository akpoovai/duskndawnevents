import { createHash } from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createAdminApp } from "../../app/lib/firebase-runtime";

export const TEST_BASE_URL = "http://127.0.0.1:3100";

export function assertIsolatedTarget() {
  const url = new URL(TEST_BASE_URL);
  if (url.port === "3000" || process.env.PORT === "3000") {
    throw new Error("Refusing to start: tests must not use port 3000.");
  }
  if (process.env.FIREBASE_PROJECT_ID !== "dusk-dawn-test" || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "dusk-dawn-test") {
    throw new Error("Refusing to start: the test project id is not dusk-dawn-test.");
  }
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") {
    throw new Error("Refusing to start: Firebase is not pointed at the local emulators.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "") !== "" || process.env.FIREBASE_PRIVATE_KEY !== "test-only-not-a-credential") {
    throw new Error("Refusing to start: live credentials are present.");
  }
}

let firestore: Firestore | undefined;

function database() {
  assertIsolatedTarget();
  const app = createAdminApp();
  if (app.options.projectId !== "dusk-dawn-test") {
    throw new Error("Refusing to start: Firebase Admin is not using dusk-dawn-test.");
  }
  firestore ??= getFirestore(app);
  return firestore;
}

function authentication() {
  assertIsolatedTarget();
  return getAuth(createAdminApp());
}

export async function emulatorToken(uid: string) {
  const custom = await authentication().createCustomToken(uid);
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=test-only-api-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    },
  );
  if (!response.ok) throw new Error("The Auth emulator did not issue a test token.");
  const body = (await response.json()) as { idToken?: string };
  if (!body.idToken) throw new Error("The Auth emulator did not return a test token.");
  return body.idToken;
}

export async function api(path: string, token: string | null, init?: RequestInit) {
  assertIsolatedTarget();
  const headers = new Headers(init?.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  return fetch(`${TEST_BASE_URL}${path}`, { ...init, headers });
}

export async function enquiryCount(email: string) {
  const snapshot = await database().collection("enquiries").where("email", "==", email).get();
  return snapshot.size;
}

export async function totalEnquiries() {
  const snapshot = await database().collection("enquiries").get();
  return snapshot.size;
}

export async function cleanupEnquiry(email: string) {
  const db = database();
  const enquiries = await db.collection("enquiries").where("email", "==", email).get();
  const notes = await db.collection("notifications").where("to", "==", email).get();
  await Promise.all([...enquiries.docs, ...notes.docs].map((doc) => doc.ref.delete()));
  const hash = createHash("sha256").update(`email:${email}`).digest("hex");
  await db.collection("enquiryGuards").doc(`e_${hash.slice(0, 40)}`).delete();
}

export async function createPortalUser(input: { email: string; role: "owner" | "staff" | "client"; name: string }) {
  const user = await authentication().createUser({ email: input.email, password: "test-only-password" });
  const now = Date.now();
  await database().collection("users").doc(user.uid).set({
    role: input.role,
    status: "active",
    name: input.name,
    email: input.email,
  });
  if (input.role === "client") {
    await database().collection("clients").doc(user.uid).set({
      name: input.name,
      email: input.email,
      phone: "9344131116",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
  }
  return user.uid;
}

export async function deletePortalUser(uid: string) {
  const db = database();
  await db.collection("users").doc(uid).delete().catch(() => undefined);
  await db.collection("clients").doc(uid).delete().catch(() => undefined);
  await authentication().deleteUser(uid).catch(() => undefined);
}
