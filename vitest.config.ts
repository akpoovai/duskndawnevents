import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { buildIsolatedChildEnv } from "./scripts/isolated-env.mjs";

const baseUrl = "http://127.0.0.1:3100";
if (new URL(baseUrl).port === "3000") {
  throw new Error("Refusing to start: tests must not use port 3000.");
}

const isolated = buildIsolatedChildEnv({
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "",
});

export default defineConfig({
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./scripts/server-only-stub.mjs", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/api/**/*.test.ts", "tests/unit/**/*.test.ts"],
    env: isolated,
    globalSetup: "./tests/global-setup.ts",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
