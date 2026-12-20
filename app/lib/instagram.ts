import "server-only";

import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";

const EXPECTED_USERNAME = "duskndawnevents";
const DEFAULT_VERSION = "v26.0";
const SESSION_PATH = path.join(process.cwd(), ".data", "instagram-session.json");

export type InstagramPost = {
  id: string;
  permalink: string;
  imageUrl: string;
  alt: string;
  mediaType: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
};

export type InstagramGallery = {
  source: "instagram" | "fallback";
  reason?: "not_configured" | "unavailable";
  posts: InstagramPost[];
};

type SessionFile = {
  accessToken: string;
  userId: string;
  username: string;
  expiresAt: string;
};

type Credentials = {
  accessToken: string;
  userId: string;
  version: string;
};

export function instagramApiVersion() {
  const configured = process.env.INSTAGRAM_API_VERSION?.trim();
  if (configured && /^v\d+\.\d+$/.test(configured)) return configured;
  return DEFAULT_VERSION;
}

export function instagramRedirectUri() {
  return process.env.INSTAGRAM_REDIRECT_URI?.trim() ?? "";
}

export function instagramAppId() {
  return process.env.INSTAGRAM_APP_ID?.trim() ?? "";
}

function appSecret() {
  return process.env.INSTAGRAM_APP_SECRET?.trim() ?? "";
}

export function oauthConfigStatus() {
  return {
    appId: Boolean(instagramAppId()),
    appSecret: Boolean(appSecret()),
    redirectUri: instagramRedirectUri(),
    version: instagramApiVersion(),
  };
}

export function createOAuthState() {
  return randomBytes(24).toString("hex");
}

export function oauthStatesMatch(expected: string, received: string) {
  const left = Buffer.from(expected);
  const right = Buffer.from(received);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function authorizationUrl(state: string) {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", instagramAppId());
  url.searchParams.set("redirect_uri", instagramRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "instagram_business_basic");
  url.searchParams.set("enable_fb_login", "false");
  url.searchParams.set("state", state);
  return url;
}

export async function loadInstagramGallery(): Promise<InstagramGallery> {
  "use cache";
  cacheLife("hours");

  try {
    const credentials = await resolveCredentials();
    if (!credentials) return { source: "fallback", reason: "not_configured", posts: [] };

    const posts = await requestMedia(credentials.accessToken, credentials.userId, credentials.version);
    if (posts.length === 0) return { source: "fallback", reason: "unavailable", posts: [] };
    return { source: "instagram", posts };
  } catch (error) {
    console.error(redact(error instanceof Error ? error.message : "Instagram feed unavailable"));
    return { source: "fallback", reason: "unavailable", posts: [] };
  }
}

async function resolveCredentials(): Promise<Credentials | null> {
  const version = instagramApiVersion();
  const envToken = clean(process.env.INSTAGRAM_ACCESS_TOKEN);
  const envUserId = clean(process.env.INSTAGRAM_USER_ID);

  if (envToken) {
    const userId = envUserId || (await userIdForToken(envToken, version));
    if (!userId) throw new Error("Instagram account could not be confirmed.");
    return { accessToken: envToken, userId, version };
  }

  const session = await readSession();
  if (!session) return null;
  if (Date.parse(session.expiresAt) <= Date.now()) throw new Error("Instagram authorization has expired.");
  return { accessToken: session.accessToken, userId: session.userId, version };
}

async function requestMedia(accessToken: string, userId: string, version: string) {
  const fields = "id,media_type,media_url,permalink,thumbnail_url,timestamp,alt_text";
  const endpoint = new URL(`https://graph.instagram.com/${version}/${userId}/media`);
  endpoint.searchParams.set("fields", fields);
  endpoint.searchParams.set("limit", "12");
  endpoint.searchParams.set("access_token", accessToken);

  const posts: InstagramPost[] = [];
  let nextUrl: string | null = endpoint.toString();
  let pages = 0;

  while (nextUrl && posts.length < 6 && pages < 3) {
    pages += 1;
    const response = await fetch(nextUrl, { cache: "no-store" });
    const body = (await response.json()) as MediaResponse;
    if (!response.ok || body.error) {
      throw new Error(body.error?.message || "Instagram media request failed");
    }

    for (const item of body.data ?? []) {
      const post = normalizePost(item);
      if (!post) continue;
      posts.push(post);
      if (posts.length === 6) break;
    }

    nextUrl = posts.length < 6 ? nextPage(body.paging?.next) : null;
  }

  return posts;
}

function normalizePost(item: MediaItem): InstagramPost | null {
  if (!item.id || !item.permalink?.startsWith("https://www.instagram.com/")) return null;
  const mediaType = item.media_type;
  if (mediaType !== "IMAGE" && mediaType !== "VIDEO" && mediaType !== "CAROUSEL_ALBUM") return null;

  const imageUrl = mediaType === "VIDEO" ? item.thumbnail_url : item.media_url || item.thumbnail_url;
  if (!imageUrl || !allowedImageUrl(imageUrl)) return null;

  return {
    id: item.id,
    permalink: item.permalink,
    imageUrl,
    alt: altText(item),
    mediaType,
  };
}

function altText(item: MediaItem) {
  const provided = item.alt_text?.replace(/\s+/g, " ").trim();
  if (provided) return provided.slice(0, 180);
  const caption = item.caption?.replace(/\s+/g, " ").trim();
  if (caption) return caption.slice(0, 180);
  return item.media_type === "VIDEO" ? "Video still from Dusk & Dawn Events on Instagram" : "Photograph from Dusk & Dawn Events on Instagram";
}

function allowedImageUrl(url: string) {
  try {
    const parsed = new URL(url);
    const pathName = parsed.pathname.toLowerCase();
    const host = parsed.hostname;
    const instagramHost = host === "cdninstagram.com" || host.endsWith(".cdninstagram.com") || host === "fbcdn.net" || host.endsWith(".fbcdn.net");
    return parsed.protocol === "https:" && instagramHost && !pathName.endsWith(".mp4") && !pathName.endsWith(".mov");
  } catch {
    return false;
  }
}

function nextPage(url: string | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "graph.instagram.com") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function userIdForToken(accessToken: string, version: string) {
  const endpoint = new URL(`https://graph.instagram.com/${version}/me`);
  endpoint.searchParams.set("fields", "user_id,username");
  endpoint.searchParams.set("access_token", accessToken);
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) return "";
  const body = (await response.json()) as MeResponse;
  const record = Array.isArray(body.data) ? body.data[0] : body;
  if (record?.username?.toLowerCase() !== EXPECTED_USERNAME) return "";
  return record.user_id ?? "";
}

export async function completeInstagramLogin(code: string) {
  const version = instagramApiVersion();
  const shortLived = await exchangeCode(code);
  if (!shortLived.permissions.includes("instagram_business_basic")) {
    throw new Error("Instagram did not grant permission to read this account's media.");
  }
  const longLived = await exchangeLongLived(shortLived.accessToken);
  const account = await accountForToken(longLived.accessToken, version);
  if (account.username.toLowerCase() !== EXPECTED_USERNAME) {
    throw new Error("The authorized Instagram account was not @duskndawnevents.");
  }

  const session: SessionFile = {
    accessToken: longLived.accessToken,
    userId: account.userId,
    username: account.username,
    expiresAt: new Date(Date.now() + longLived.expiresIn * 1000).toISOString(),
  };
  const stored = await writeSession(session);
  if (!stored) throw new Error("Instagram connection could not be saved.");
  return { username: account.username, expiresAt: session.expiresAt };
}

async function exchangeCode(code: string) {
  const body = new URLSearchParams({
    client_id: instagramAppId(),
    client_secret: appSecret(),
    grant_type: "authorization_code",
    redirect_uri: instagramRedirectUri(),
    code: code.replace(/#_$/, ""),
  });
  const response = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body,
    cache: "no-store",
  });
  const payload = (await response.json()) as TokenResponse;
  const record = Array.isArray(payload.data) ? payload.data[0] : payload;
  if (!response.ok || !record?.access_token) {
    throw new Error("Instagram did not return an access token.");
  }
  const permissions = String(record.permissions ?? "")
    .split(/[,\s]+/)
    .map((permission) => permission.trim())
    .filter(Boolean);
  return { accessToken: record.access_token, permissions };
}

async function exchangeLongLived(shortLivedToken: string) {
  const endpoint = new URL("https://graph.instagram.com/access_token");
  endpoint.searchParams.set("grant_type", "ig_exchange_token");
  endpoint.searchParams.set("client_secret", appSecret());
  endpoint.searchParams.set("access_token", shortLivedToken);
  const response = await fetch(endpoint, { cache: "no-store" });
  const payload = (await response.json()) as LongTokenResponse;
  if (!response.ok || !payload.access_token || !payload.expires_in) {
    throw new Error("Instagram did not return a long-lived token.");
  }
  return { accessToken: payload.access_token, expiresIn: payload.expires_in };
}

async function accountForToken(accessToken: string, version: string) {
  const endpoint = new URL(`https://graph.instagram.com/${version}/me`);
  endpoint.searchParams.set("fields", "user_id,username");
  endpoint.searchParams.set("access_token", accessToken);
  const response = await fetch(endpoint, { cache: "no-store" });
  const body = (await response.json()) as MeResponse;
  const record = Array.isArray(body.data) ? body.data[0] : body;
  if (!response.ok || !record?.user_id || !record.username) {
    throw new Error("Instagram did not return the professional account id.");
  }
  return { userId: record.user_id, username: record.username };
}

async function readSession(): Promise<SessionFile | null> {
  try {
    const raw = await readFile(SESSION_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<SessionFile>;
    if (!parsed.accessToken || !parsed.userId || !parsed.username || !parsed.expiresAt) return null;
    return parsed as SessionFile;
  } catch {
    return null;
  }
}

async function writeSession(session: SessionFile) {
  try {
    await mkdir(path.dirname(SESSION_PATH), { recursive: true });
    await writeFile(SESSION_PATH, JSON.stringify(session, null, 2), { mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

function clean(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.startsWith("your-") || trimmed === "changeme") return "";
  return trimmed;
}

export function redact(message: string, extra: string[] = []) {
  let output = message
    .replace(/IG[A-Za-z0-9_-]{10,}/g, "[redacted]")
    .replace(/(access_token|client_secret|code)=[^&\s"']+/gi, "$1=[redacted]");
  for (const secret of extra) {
    if (secret.length >= 8) output = output.split(secret).join("[redacted]");
  }
  return output;
}

type MediaItem = {
  id?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  alt_text?: string;
  caption?: string;
};

type MediaResponse = {
  data?: MediaItem[];
  paging?: { next?: string };
  error?: { message?: string };
};

type MeRecord = { user_id?: string; username?: string };
type MeResponse = MeRecord & { data?: MeRecord[] };

type TokenRecord = { access_token?: string; user_id?: string | number; permissions?: string };
type TokenResponse = TokenRecord & { data?: TokenRecord[]; error_message?: string };
type LongTokenResponse = { access_token?: string; expires_in?: number };
