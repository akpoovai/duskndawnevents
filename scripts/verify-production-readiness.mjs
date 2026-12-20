import { readFileSync } from "node:fs";

const requiredFirebase = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
];

const requiredR2 = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME", "R2_ENDPOINT"];

const requiredIndexes = [
  "assets:status,subGalleryId",
  "clientPortalNotifications:clientId,createdAt:desc",
  "clientPortalNotifications:clientId,dedupeKey",
  "clientPortalNotifications:clientId,read",
  "adminNotifications:reminderId,notifyAt",
];

function loadEnvFile(path) {
  const values = new Map();
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return values;
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values.set(key, value);
  }
  return values;
}

function presence(values, key) {
  if (!values.has(key)) return "UNSET";
  return values.get(key) ? "SET" : "EMPTY";
}

function indexKey(entry) {
  const fields = (entry.fields ?? [])
    .map((field) => (field.order === "DESCENDING" ? `${field.fieldPath}:desc` : field.fieldPath))
    .join(",");
  return `${entry.collectionGroup}:${fields}`;
}

const values = loadEnvFile(new URL("../.env.local", import.meta.url));
const indexes = JSON.parse(readFileSync(new URL("../firestore.indexes.json", import.meta.url), "utf8"));
const recorded = new Set((indexes.indexes ?? []).map(indexKey));

console.log("Production readiness. Secret values are not printed.");
console.log(`env_local ${values.size > 0 ? "present" : "missing"}`);

for (const key of [...requiredFirebase, ...requiredR2]) {
  console.log(`${key} ${presence(values, key)}`);
}

const project = values.get("FIREBASE_PROJECT_ID") ?? "";
const clientProject = values.get("NEXT_PUBLIC_FIREBASE_PROJECT_ID") ?? "";
console.log(`firebase_project_ids_match ${project !== "" && project === clientProject}`);
console.log(`firebase_project_is_test_project ${project === "dusk-dawn-test" || clientProject === "dusk-dawn-test"}`);
console.log(`firebase_private_key_looks_like_pem ${(values.get("FIREBASE_PRIVATE_KEY") ?? "").includes("BEGIN")}`);

const endpoint = values.get("R2_ENDPOINT") ?? "";
const accountId = values.get("R2_ACCOUNT_ID") ?? "";
let endpointHttps = false;
let endpointMatchesAccount = false;
try {
  const parsed = new URL(endpoint);
  endpointHttps = parsed.protocol === "https:";
  endpointMatchesAccount = (parsed.hostname.split(".")[0] ?? "") === accountId && accountId !== "";
} catch {
  endpointHttps = false;
}
console.log(`r2_endpoint_https ${endpointHttps}`);
console.log(`r2_endpoint_matches_account ${endpointMatchesAccount}`);
console.log(`emulator_mode_unset ${!values.get("DUSK_FIREBASE_MODE") && !values.get("NEXT_PUBLIC_DUSK_FIREBASE_MODE")}`);

for (const key of requiredIndexes) {
  console.log(`index ${key} ${recorded.has(key) ? "recorded" : "missing"}`);
}

console.log("live_r2_contact skipped");
console.log("live_firebase_contact skipped");
console.log("index_deploy skipped");
