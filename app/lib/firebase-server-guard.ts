import {
  AUTH_EMULATOR_HOST,
  FAKE_API_KEY,
  FAKE_APP_ID,
  FAKE_AUTH_DOMAIN,
  FAKE_CLIENT_EMAIL,
  FAKE_MEASUREMENT_ID,
  FAKE_PRIVATE_KEY,
  FAKE_R2_ACCESS_KEY,
  FAKE_R2_ACCOUNT,
  FAKE_R2_BUCKET,
  FAKE_R2_ENDPOINT,
  FAKE_R2_SECRET,
  FAKE_SENDER_ID,
  FAKE_STORAGE_BUCKET,
  FIRESTORE_EMULATOR_HOST,
  TEST_PORT,
  TEST_PROJECT_ID,
  type FirebaseRuntimeMode,
} from "./firebase-safety";

function exact(name: string, expected: string) {
  const actual = process.env[name]?.trim() ?? "";
  if (actual !== expected) {
    throw new Error(`Refusing to start: ${name} is missing or is not the isolated test value.`);
  }
}

function loopbackHost(name: string) {
  const host = (process.env[name] ?? "").split(":")[0];
  if (host !== "127.0.0.1") {
    throw new Error(`Refusing to start: ${name} is not a local emulator address.`);
  }
}

export function firebaseRuntimeMode(): FirebaseRuntimeMode {
  const server = process.env.DUSK_FIREBASE_MODE?.trim() ?? "";
  const client = process.env.NEXT_PUBLIC_DUSK_FIREBASE_MODE?.trim() ?? "";
  if (server === "" && client === "") return "production";
  if (server === "emulator" && client === "emulator") return "emulator";
  throw new Error("Refusing to start: Firebase mode is incomplete.");
}

export function assertServerEmulator(): void {
  if (firebaseRuntimeMode() !== "emulator") {
    throw new Error("Refusing to start: emulator mode is not fully set.");
  }
  if ((process.env.PORT ?? "").trim() !== TEST_PORT) {
    throw new Error("Refusing to start: the test server must use port 3100.");
  }

  const privateKey = process.env.FIREBASE_PRIVATE_KEY ?? "";
  if (privateKey.includes("BEGIN ") || privateKey !== FAKE_PRIVATE_KEY) {
    throw new Error("Refusing to start: Firebase Admin private key is not a test credential.");
  }
  if ((process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "").trim() !== "") {
    throw new Error("Refusing to start: Application Default Credentials are set.");
  }

  exact("FIREBASE_PROJECT_ID", TEST_PROJECT_ID);
  exact("NEXT_PUBLIC_FIREBASE_PROJECT_ID", TEST_PROJECT_ID);
  exact("GCLOUD_PROJECT", TEST_PROJECT_ID);
  exact("GOOGLE_CLOUD_PROJECT", TEST_PROJECT_ID);
  exact("FIREBASE_AUTH_EMULATOR_HOST", AUTH_EMULATOR_HOST);
  exact("FIRESTORE_EMULATOR_HOST", FIRESTORE_EMULATOR_HOST);
  exact("NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST", AUTH_EMULATOR_HOST);
  exact("NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST", FIRESTORE_EMULATOR_HOST);
  exact("FIREBASE_CLIENT_EMAIL", FAKE_CLIENT_EMAIL);
  exact("NEXT_PUBLIC_FIREBASE_API_KEY", FAKE_API_KEY);
  exact("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", FAKE_AUTH_DOMAIN);
  exact("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", FAKE_STORAGE_BUCKET);
  exact("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID", FAKE_SENDER_ID);
  exact("NEXT_PUBLIC_FIREBASE_APP_ID", FAKE_APP_ID);
  exact("NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID", FAKE_MEASUREMENT_ID);
  exact("R2_ACCOUNT_ID", FAKE_R2_ACCOUNT);
  exact("R2_ACCESS_KEY_ID", FAKE_R2_ACCESS_KEY);
  exact("R2_SECRET_ACCESS_KEY", FAKE_R2_SECRET);
  exact("R2_BUCKET_NAME", FAKE_R2_BUCKET);
  exact("R2_ENDPOINT", FAKE_R2_ENDPOINT);
  loopbackHost("FIREBASE_AUTH_EMULATOR_HOST");
  loopbackHost("FIRESTORE_EMULATOR_HOST");
  loopbackHost("NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST");
  loopbackHost("NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST");
}

export function assertProductionIsolation(): void {
  if ((process.env.FIRESTORE_EMULATOR_HOST ?? "").trim() || (process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "").trim()) {
    throw new Error("Refusing to start: emulator hosts are set without the isolated test mode.");
  }
}
