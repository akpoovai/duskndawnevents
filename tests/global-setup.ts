import { execFileSync } from "node:child_process";

export default function setup() {
  execFileSync(process.execPath, ["scripts/preflight-test-suite.mjs"], {
    stdio: "inherit",
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      TMPDIR: process.env.TMPDIR ?? "",
      NODE_ENV: "test",
    },
  });
}
