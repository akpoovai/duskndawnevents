import { readFile } from "node:fs/promises";
import path from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

if (process.env.DUSK_FIREBASE_MODE === "emulator" || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error("Refusing to provision an owner while the isolated Firebase test mode is active.");
  process.exit(1);
}

const envPath = path.join(process.cwd(), ".env.local");
const env = parseEnv(await readFile(envPath, "utf8").catch(() => ""));
const email = (process.env.STUDIO_OWNER_EMAIL || env.STUDIO_OWNER_EMAIL || "").trim().toLowerCase();

if (!email.includes("@")) {
  console.error("Set STUDIO_OWNER_EMAIL to an existing Firebase Authentication user, then run this script again.");
  process.exit(1);
}

initializeApp({
  credential: cert({
    projectId: required(env, "FIREBASE_PROJECT_ID"),
    clientEmail: required(env, "FIREBASE_CLIENT_EMAIL"),
    privateKey: required(env, "FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
  }),
});

const auth = getAuth();
const db = getFirestore();
let user;
try {
  user = await auth.getUserByEmail(email);
} catch {
  console.error("No Authentication user exists for that email. Create the user in Firebase Authentication first. This script does not create a password.");
  process.exit(1);
}

const ref = db.collection("users").doc(user.uid);
const snap = await ref.get();
const current = snap.data()?.role;
if (current === "client") {
  console.error("This account is a client and was not changed.");
  process.exit(1);
}
if (current === "owner" && snap.data()?.status === "active") {
  console.log("This account is already the studio owner. No other accounts were changed.");
  process.exit(0);
}

await ref.set(
  {
    role: "owner",
    status: "active",
    email: user.email ?? email,
    name: String(snap.data()?.name || user.displayName || ""),
    ...(snap.exists ? {} : { createdAt: Date.now() }),
  },
  { merge: true },
);

console.log(
  current === "staff"
    ? "The selected staff account is now the studio owner. No password was changed, and no other accounts were changed."
    : "The studio owner role is saved. No password was set or changed, and no other accounts were changed.",
);

function required(source, key) {
  const value = source[key]?.trim() ?? "";
  if (!value) {
    console.error(`Missing ${key}.`);
    process.exit(1);
  }
  return value;
}

function parseEnv(source) {
  const out = {};
  for (const line of source.split("\n")) {
    if (!line || line.trim().startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index < 0) continue;
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[line.slice(0, index).trim()] = value;
  }
  return out;
}
