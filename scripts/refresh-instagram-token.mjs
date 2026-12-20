import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const envPath = path.join(process.cwd(), ".env.local");
const sessionPath = path.join(process.cwd(), ".data", "instagram-session.json");

const env = await readFile(envPath, "utf8").catch(() => "");
const envToken = valueOf(env, "INSTAGRAM_ACCESS_TOKEN");
const session = await readSession();
const token = envToken || session?.accessToken || "";

if (!token) {
  console.error("No Instagram token was found in .env.local or .data/instagram-session.json.");
  process.exit(1);
}

const endpoint = new URL("https://graph.instagram.com/refresh_access_token");
endpoint.searchParams.set("grant_type", "ig_refresh_token");
endpoint.searchParams.set("access_token", token);

const response = await fetch(endpoint);
const payload = await response.json();

if (!response.ok || typeof payload.access_token !== "string" || typeof payload.expires_in !== "number") {
  console.error("Instagram did not refresh the token. Refresh only works when the token is still valid and at least 24 hours old. If it has expired, sign in as staff and connect again at /admin/instagram.");
  process.exit(1);
}

if (envToken) {
  const next = upsert(env, "INSTAGRAM_ACCESS_TOKEN", payload.access_token);
  await writeFile(envPath, next.endsWith("\n") ? next : `${next}\n`, { mode: 0o600 });
} else if (session) {
  session.accessToken = payload.access_token;
  session.expiresAt = new Date(Date.now() + payload.expires_in * 1000).toISOString();
  await writeFile(sessionPath, JSON.stringify(session, null, 2), { mode: 0o600 });
}

const days = Math.round(payload.expires_in / 86400);
console.log(`The Instagram token was refreshed and lasts about ${days} days. Copy the new value into the host yourself. Do not paste it into chat.`);

function valueOf(source, key) {
  const line = source.split("\n").find((entry) => entry.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim() : "";
}

function upsert(source, key, value) {
  const line = `${key}=${value}`;
  if (source.split("\n").some((entry) => entry.startsWith(`${key}=`))) {
    return source.replace(new RegExp(`^${key}=.*$`, "m"), () => line);
  }
  return `${source.trim()}\n${line}\n`;
}

async function readSession() {
  try {
    const parsed = JSON.parse(await readFile(sessionPath, "utf8"));
    if (!parsed.accessToken || !parsed.userId || !parsed.username) return null;
    return parsed;
  } catch {
    return null;
  }
}
