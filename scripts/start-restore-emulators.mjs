import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const javaHome = "/opt/homebrew/opt/openjdk@21";
const javaBin = path.join(javaHome, "bin", "java");
if (!existsSync(javaBin)) {
  console.error("Java runtime was not found. Install OpenJDK 21 before starting the restore emulators.");
  process.exit(1);
}

const env = {
  PATH: `${path.join(javaHome, "bin")}:${process.env.PATH ?? ""}`,
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "/tmp",
  JAVA_HOME: javaHome,
  USER: process.env.USER ?? "",
};

const child = spawn(
  path.join("node_modules", ".bin", "firebase"),
  [
    "emulators:start",
    "--only",
    "auth,firestore",
    "--project",
    "dusk-dawn-restore-test",
    "--config",
    "firebase.restore.json",
  ],
  { env, stdio: "inherit" },
);

child.on("exit", (code) => process.exit(code ?? 1));
