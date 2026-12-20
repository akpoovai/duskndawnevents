import { spawnSync } from "node:child_process";
import { buildIsolatedChildEnv } from "./isolated-env.mjs";

const base = buildIsolatedChildEnv({
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "",
});

const cases = [
  ["import-only", base],
  ["safe", base],
  ["missing-production", { PATH: base.PATH ?? "" }],
  ["reject-project", { ...base, FIREBASE_PROJECT_ID: "other-project" }],
  ["reject-host", { ...base, FIRESTORE_EMULATOR_HOST: "203.0.113.5:8080" }],
  ["reject-port", { ...base, PORT: "3000" }],
  ["reject-pem", { ...base, FIREBASE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nnot-real\n-----END PRIVATE KEY-----" }],
  ["reject-adc", { ...base, GOOGLE_APPLICATION_CREDENTIALS: "/tmp/not-a-credential.json" }],
  ["reject-r2", { ...base, R2_ENDPOINT: "https://example.r2.cloudflarestorage.com" }],
  ["reject-partial-mode", { ...base, NEXT_PUBLIC_DUSK_FIREBASE_MODE: "" }],
  ["reject-emulator-without-mode", {
    PATH: base.PATH ?? "",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    FIREBASE_PROJECT_ID: "dusk-dawn-test",
    FIREBASE_CLIENT_EMAIL: "test-only@dusk-dawn-test.example",
    FIREBASE_PRIVATE_KEY: "test-only-not-a-credential",
  }],
];

let failed = 0;
for (const [name, env] of cases) {
  const child = spawnSync(
    process.execPath,
    ["--import", "./scripts/isolation-loader.mjs", "scripts/isolation-case.ts", name],
    { env, encoding: "utf8" },
  );
  const output = `${child.stdout ?? ""}${child.stderr ?? ""}`.trim();
  const ok = child.status === 0 && output.includes("RESULT pass");
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) console.log(output);
}

if (failed > 0) {
  console.error(`Isolation checks failed: ${failed}`);
  process.exit(1);
}
console.log("Isolation checks passed. No live credential was copied and no service was contacted.");
