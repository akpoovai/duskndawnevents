import { execFileSync, spawnSync } from "node:child_process";
import { buildIsolatedChildEnv } from "./isolated-env.mjs";

const baseUrl = "http://127.0.0.1:3100";
const parsed = new URL(baseUrl);
if (parsed.port === "3000") {
  console.error("Refusing to start: tests must not use port 3000.");
  process.exit(1);
}

async function status(url) {
  const response = await fetch(url);
  return response.status;
}

const authStatus = await status("http://127.0.0.1:9099/");
const firestoreStatus = await status("http://127.0.0.1:8080/");
if (authStatus !== 200) {
  console.error("Refusing to start: the Auth emulator is not reachable.");
  process.exit(1);
}
if (firestoreStatus !== 200) {
  console.error("Refusing to start: the Firestore emulator is not reachable.");
  process.exit(1);
}

const firestorePid = execFileSync("lsof", ["-nP", "-t", "-iTCP:8080", "-sTCP:LISTEN"], { encoding: "utf8" }).trim().split("\n")[0];
const firestoreCommand = execFileSync("ps", ["-p", firestorePid, "-o", "command="], { encoding: "utf8" });
if (!firestoreCommand.includes("--project_id") || !firestoreCommand.includes("dusk-dawn-test") || !firestoreCommand.includes("127.0.0.1")) {
  console.error("Refusing to start: Firestore is not the local dusk-dawn-test emulator.");
  process.exit(1);
}
const authListen = execFileSync("lsof", ["-nP", "-iTCP:9099", "-sTCP:LISTEN"], { encoding: "utf8" });
const authPid = execFileSync("lsof", ["-nP", "-t", "-iTCP:9099", "-sTCP:LISTEN"], { encoding: "utf8" }).trim().split("\n")[0];
const authCommand = execFileSync("ps", ["-p", authPid, "-o", "command="], { encoding: "utf8" });
if (!authListen.includes("127.0.0.1:9099") || !authCommand.toLowerCase().includes("emulator")) {
  console.error("Refusing to start: Auth is not listening on the local emulator.");
  process.exit(1);
}

const env = buildIsolatedChildEnv({
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "",
});
const probe = spawnSync(
  process.execPath,
  ["--import", "./scripts/isolation-loader.mjs", "scripts/preflight-probe.mjs"],
  { env, encoding: "utf8" },
);
process.stdout.write(probe.stdout ?? "");
process.stderr.write(probe.stderr ?? "");
if (probe.status !== 0) process.exit(probe.status ?? 1);
console.log("Preflight passed. Auth and Firestore emulators are local, project is dusk-dawn-test, R2 is disabled, and port 3000 is not used.");
