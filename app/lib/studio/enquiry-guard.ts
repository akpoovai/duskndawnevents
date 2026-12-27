import "server-only";

import { createHash } from "node:crypto";
import { adminDb } from "../firebase-admin";

const EMAIL_WINDOW_MS = 24 * 60 * 60 * 1000;
const EMAIL_LIMIT = 3;
const IP_HOUR_MS = 60 * 60 * 1000;
const IP_HOUR_LIMIT = 5;
const IP_DAY_MS = 24 * 60 * 60 * 1000;
const IP_DAY_LIMIT = 20;

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:]{2,45}$/i;

export function enquirySourceKey(request: Request) {
  if (process.env.VERCEL) {
    return parseIp(request.headers.get("x-vercel-forwarded-for")?.split(",")[0]);
  }
  const hops = Number(process.env.TRUSTED_PROXY_HOPS);
  if (Number.isInteger(hops) && hops > 0) {
    const chain = (request.headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    return parseIp(chain.at(-hops));
  }
  if (process.env.NODE_ENV === "development") return "local";
  return null;
}

export function enquiryDigest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function reserveEnquiryEmail(emailHash: string, contentHash: string) {
  const ref = adminDb.collection("enquiryGuards").doc(`e_${emailHash.slice(0, 40)}`);
  return adminDb.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    const now = Date.now();
    const data = snap.data();
    if (data?.recentHash === contentHash && now - Number(data.recentAt ?? 0) < EMAIL_WINDOW_MS) return "duplicate" as const;
    const fresh = !data || now - Number(data.windowStart ?? 0) >= EMAIL_WINDOW_MS;
    const count = fresh ? 0 : Number(data.count ?? 0);
    if (count >= EMAIL_LIMIT) return "limited" as const;
    transaction.set(
      ref,
      {
        windowStart: fresh ? now : Number(data?.windowStart ?? now),
        count: count + 1,
        recentHash: contentHash,
        recentAt: now,
        updatedAt: now,
      },
      { merge: true },
    );
    return "ok" as const;
  });
}

export async function releaseEnquiryEmail(emailHash: string, contentHash: string) {
  const ref = adminDb.collection("enquiryGuards").doc(`e_${emailHash.slice(0, 40)}`);
  await adminDb.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    const data = snap.data();
    if (data?.recentHash !== contentHash) return;
    transaction.set(
      ref,
      {
        count: Math.max(0, Number(data.count ?? 1) - 1),
        recentHash: null,
        recentAt: null,
        updatedAt: Date.now(),
      },
      { merge: true },
    );
  });
}

export async function reserveEnquirySource(sourceHash: string) {
  if (sourceHash === enquiryDigest("source:local")) return "ok" as const;
  const ref = adminDb.collection("enquiryGuards").doc(`s_${sourceHash.slice(0, 40)}`);
  return adminDb.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    const now = Date.now();
    const data = snap.data() ?? {};
    const hourFresh = now - Number(data.hourStart ?? 0) >= IP_HOUR_MS;
    const dayFresh = now - Number(data.dayStart ?? 0) >= IP_DAY_MS;
    const hourCount = hourFresh ? 0 : Number(data.hourCount ?? 0);
    const dayCount = dayFresh ? 0 : Number(data.dayCount ?? 0);
    if (hourCount >= IP_HOUR_LIMIT || dayCount >= IP_DAY_LIMIT) return "limited" as const;
    transaction.set(
      ref,
      {
        hourStart: hourFresh ? now : Number(data.hourStart ?? now),
        hourCount: hourCount + 1,
        dayStart: dayFresh ? now : Number(data.dayStart ?? now),
        dayCount: dayCount + 1,
        updatedAt: now,
      },
      { merge: true },
    );
    return "ok" as const;
  });
}

function parseIp(value: string | undefined) {
  const candidate = value?.trim() ?? "";
  if (IPV4.test(candidate)) {
    const parts = candidate.split(".").map(Number);
    if (parts.every((part) => part >= 0 && part <= 255)) return candidate;
  }
  if (candidate.includes(":") && IPV6.test(candidate)) return candidate.toLowerCase();
  return null;
}
