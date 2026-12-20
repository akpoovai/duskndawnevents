import { readFileSync } from "node:fs";
import { isolatedTestEnv } from "../app/lib/firebase-safety.ts";

function liveEntries(file) {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return new Map();
  }
  const entries = new Map();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Z0-9_]+$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    entries.set(key, value);
  }
  return entries;
}

export function buildIsolatedChildEnv(runtime) {
  const env = isolatedTestEnv(runtime);
  const live = liveEntries(new URL("../.env.local", import.meta.url));
  for (const key of live.keys()) {
    if (env[key] === undefined) env[key] = "blocked-by-test-runner";
  }
  for (const [key, value] of live) {
    if (!env[key]) {
      throw new Error(`Refusing to start: ${key} is not overridden.`);
    }
    if (value && env[key] === value) {
      throw new Error(`Refusing to start: ${key} matches the local environment file.`);
    }
  }
  if (env.PORT !== "3100") {
    throw new Error("Refusing to start: the test server must use port 3100.");
  }
  if (String(env.FIREBASE_PROJECT_ID) !== "dusk-dawn-test") {
    throw new Error("Refusing to start: the test project id is not dusk-dawn-test.");
  }
  return env;
}
