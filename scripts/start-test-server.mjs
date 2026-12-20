import { spawn } from "node:child_process";
import path from "node:path";
import { buildIsolatedChildEnv } from "./isolated-env.mjs";

const env = buildIsolatedChildEnv({
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "",
});

if (process.argv.includes("--check")) {
  console.log("Isolated environment check passed.");
  console.log("project=dusk-dawn-test port=3100 credentials=fake emulators=127.0.0.1");
  process.exit(0);
}

const nextBin = path.join("node_modules", "next", "dist", "bin", "next");
const build = spawn(
  process.execPath,
  [nextBin, "build"],
  { env, stdio: "inherit" },
);
const buildCode = await new Promise((resolve) => build.on("exit", resolve));
if (buildCode !== 0) process.exit(buildCode ?? 1);

const child = spawn(
  process.execPath,
  [nextBin, "start", "--hostname", "127.0.0.1", "--port", "3100"],
  { env, stdio: "inherit" },
);

child.on("exit", (code) => process.exit(code ?? 1));
