export const TEST_PROJECT_ID = "dusk-dawn-test";
export const TEST_PORT = "3100";
export const AUTH_EMULATOR_HOST = "127.0.0.1:9099";
export const FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
export const FAKE_CLIENT_EMAIL = "test-only@dusk-dawn-test.example";
export const FAKE_PRIVATE_KEY = "test-only-not-a-credential";
export const FAKE_API_KEY = "test-only-api-key";
export const FAKE_AUTH_DOMAIN = "dusk-dawn-test.firebaseapp.com";
export const FAKE_STORAGE_BUCKET = "dusk-dawn-test.appspot.com";
export const FAKE_SENDER_ID = "000000000000";
export const FAKE_APP_ID = "1:000000000000:web:testonly";
export const FAKE_MEASUREMENT_ID = "test-only-measurement";
export const FAKE_R2_ACCOUNT = "dusk-dawn-test";
export const FAKE_R2_ACCESS_KEY = "test-only-access-key";
export const FAKE_R2_SECRET = "test-only-secret";
export const FAKE_R2_BUCKET = "dusk-dawn-test-disabled";
export const FAKE_R2_ENDPOINT = "http://127.0.0.1:0";

export type FirebaseRuntimeMode = "production" | "emulator";

export function clientFirebaseMode(): FirebaseRuntimeMode {
  const client = process.env.NEXT_PUBLIC_DUSK_FIREBASE_MODE?.trim() ?? "";
  if (client === "") return "production";
  if (client === "emulator") return "emulator";
  throw new Error("Refusing to start: Firebase mode is incomplete.");
}

export function isolatedTestEnv(runtime: { PATH?: string; HOME?: string; TMPDIR?: string }): Record<string, string> {
  return {
    PATH: runtime.PATH ?? "",
    HOME: runtime.HOME ?? "",
    TMPDIR: runtime.TMPDIR ?? "",
    PORT: TEST_PORT,
    DUSK_FIREBASE_MODE: "emulator",
    NEXT_PUBLIC_DUSK_FIREBASE_MODE: "emulator",
    FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
    GCLOUD_PROJECT: TEST_PROJECT_ID,
    GOOGLE_CLOUD_PROJECT: TEST_PROJECT_ID,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST: FIRESTORE_EMULATOR_HOST,
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR_HOST,
    NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST: FIRESTORE_EMULATOR_HOST,
    FIREBASE_CLIENT_EMAIL: FAKE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: FAKE_PRIVATE_KEY,
    GOOGLE_APPLICATION_CREDENTIALS: "",
    NEXT_PUBLIC_FIREBASE_API_KEY: FAKE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: FAKE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: FAKE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: FAKE_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: FAKE_APP_ID,
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: FAKE_MEASUREMENT_ID,
    R2_ACCOUNT_ID: FAKE_R2_ACCOUNT,
    R2_ACCESS_KEY_ID: FAKE_R2_ACCESS_KEY,
    R2_SECRET_ACCESS_KEY: FAKE_R2_SECRET,
    R2_BUCKET_NAME: FAKE_R2_BUCKET,
    R2_ENDPOINT: FAKE_R2_ENDPOINT,
  };
}
