import { defineConfig } from "@playwright/test";
import { isolatedTestEnv } from "./app/lib/firebase-safety";

const baseURL = "http://127.0.0.1:3100";
if (new URL(baseURL).port === "3000") {
  throw new Error("Refusing to start: tests must not use port 3000.");
}

const isolated = isolatedTestEnv({
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "",
});
for (const [key, value] of Object.entries(isolated)) {
  if (key === "PATH" || key === "HOME" || key === "TMPDIR") continue;
  process.env[key] = value;
}

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: "line",
  globalSetup: "./tests/global-setup.ts",
  use: {
    baseURL,
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
