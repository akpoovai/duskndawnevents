#!/usr/bin/env node
/**
 * Read-only inventory of Firestore, Firebase Auth, and R2 for handover cleanup planning.
 * Does not delete or mutate anything. Requires DUSK_PRODUCTION_AUDIT=1 and production env.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const ROOT = resolve(import.meta.dirname, "..");
const OUT_PATH = resolve(ROOT, "PRODUCTION_DATA_CLEANUP_AUDIT.md");

function loadEnvLocal() {
  const path = resolve(ROOT, ".env.local");
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error("Missing .env.local in project root.");
  }
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    val = val.replace(/\\n/g, "\n");
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

function assertAuditSafe() {
  if (process.env.DUSK_PRODUCTION_AUDIT !== "1") {
    throw new Error("Set DUSK_PRODUCTION_AUDIT=1 to run a live production read-only audit.");
  }
  if ((process.env.FIRESTORE_EMULATOR_HOST ?? "").trim() || (process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "").trim()) {
    throw new Error("Refusing: Firebase emulator hosts are set.");
  }
  const projectId = (process.env.FIREBASE_PROJECT_ID ?? "").trim();
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is missing.");
  if (projectId === "dusk-dawn-test") {
    throw new Error("Refusing: project id is the isolated test project.");
  }
  if ((process.env.DUSK_FIREBASE_MODE ?? "").trim() === "emulator") {
    throw new Error("Refusing: DUSK_FIREBASE_MODE is emulator.");
  }
}

function normalizePrivateKey(raw) {
  let privateKey = raw.trim();
  if (
    (privateKey.startsWith('"') && privateKey.endsWith('"')) ||
    (privateKey.startsWith("'") && privateKey.endsWith("'"))
  ) {
    privateKey = privateKey.slice(1, -1);
  }
  return privateKey.replace(/\\n/g, "\n").trim();
}

function initFirebase() {
  const projectId = process.env.FIREBASE_PROJECT_ID.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL.trim();
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY ?? "");
  if (!clientEmail || !privateKey) throw new Error("Firebase Admin credentials incomplete in .env.local.");
  if (!getApps().length) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  }
  return { db: getFirestore(), auth: getAuth() };
}

function initR2() {
  const endpoint = (process.env.R2_ENDPOINT ?? "").trim();
  const bucketName = (process.env.R2_BUCKET_NAME ?? "").trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID ?? "").trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY ?? "").trim();
  if (!endpoint || !bucketName || !accessKeyId || !secretAccessKey) {
    return { client: null, bucketName: "", skipped: "R2 credentials missing" };
  }
  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });
  return { client, bucketName, skipped: null };
}

const TEST_EMAIL_RE =
  /@dusk-dawn-test\.example$/i;
const EXAMPLE_EMAIL_RE = /@example\.com$/i;
const TEST_PHONE = "9344131116";
const TEST_NAME_PATTERNS = [
  /workflow/i,
  /^suite /i,
  /^export client$/i,
  /^event client$/i,
  /^other client$/i,
  /^client a$/i,
  /^client b$/i,
  /^c26 /i,
  /^reliability /i,
  /^backup /i,
  /^logout /i,
  /^photo owner$/i,
  /^gallery job /i,
  /^website workflow/i,
  /^portal-ui/i,
];

function classifyPortalAccount({ role, email, name, phone }) {
  const reasons = [];
  if (role === "owner") return { tier: "PROTECT_PRODUCTION", reasons: ["role:owner"] };
  if (role === "staff") return { tier: "PROTECT_PRODUCTION", reasons: ["role:staff"] };
  if (TEST_EMAIL_RE.test(email ?? "")) reasons.push("email:dusk-dawn-test.example");
  if (EXAMPLE_EMAIL_RE.test(email ?? "")) reasons.push("email:example.com");
  for (const pattern of TEST_NAME_PATTERNS) {
    if (pattern.test(name ?? "")) {
      reasons.push(`name:${pattern.source}`);
      break;
    }
  }
  if ((phone ?? "").replace(/\D/g, "").endsWith(TEST_PHONE)) reasons.push("phone:test-default");
  if (reasons.length) return { tier: "LIKELY_TEST", reasons };
  if (role === "client") return { tier: "UNCERTAIN_CLIENT", reasons: ["manual-review"] };
  return { tier: "UNCERTAIN", reasons: ["manual-review"] };
}

function classifyEnquiry(data) {
  const email = String(data.email ?? "");
  const name = String(data.name ?? "");
  const reasons = [];
  if (EXAMPLE_EMAIL_RE.test(email)) reasons.push("email:example.com");
  if (TEST_EMAIL_RE.test(email)) reasons.push("email:dusk-dawn-test.example");
  if (/workflow|suite-|test/i.test(email) || /workflow|test enquiry/i.test(name)) reasons.push("label:test-pattern");
  if (reasons.length) return { tier: "LIKELY_TEST", reasons };
  return { tier: "UNCERTAIN", reasons: ["could-be-real-lead"] };
}

function fmtTs(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return new Date(value).toISOString().slice(0, 10);
}

async function listAllAuthUsers(auth) {
  const users = [];
  let pageToken;
  do {
    const res = await auth.listUsers(1000, pageToken);
    users.push(...res.users);
    pageToken = res.pageToken;
  } while (pageToken);
  return users;
}

async function fetchCollection(db, name) {
  const snap = await db.collection(name).get();
  return snap.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
}

async function countSubcollection(db, eventId, name) {
  const snap = await db.collection("events").doc(eventId).collection(name).count().get();
  return snap.data().count;
}

async function listR2Keys(client, bucketName) {
  const keys = [];
  let token;
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucketName, ContinuationToken: token }),
    );
    for (const item of res.Contents ?? []) {
      if (item.Key) keys.push(item.Key);
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

function mdTable(rows) {
  if (!rows.length) return "_None._\n";
  const header = Object.keys(rows[0]);
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
  ];
  for (const row of rows) {
    lines.push(`| ${header.map((h) => String(row[h] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`);
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  loadEnvLocal();
  assertAuditSafe();
  const projectId = process.env.FIREBASE_PROJECT_ID.trim();
  const { db, auth } = initFirebase();
  const r2 = initR2();

  const [
    usersFs,
    clients,
    events,
    enquiries,
    adminNotices,
    portalNotices,
    clientRecords,
    activityLogs,
    uploadAssets,
    albumProjects,
    downloadJobs,
    deletionJobs,
    siteContent,
    enquiryGuards,
    notificationDispatches,
    notificationDispatchLogs,
    outboundNotifications,
    deletionLogs,
    adminReminders,
  ] = await Promise.all([
      fetchCollection(db, "users"),
      fetchCollection(db, "clients"),
      fetchCollection(db, "events"),
      fetchCollection(db, "enquiries"),
      fetchCollection(db, "adminNotifications"),
      fetchCollection(db, "clientPortalNotifications"),
      fetchCollection(db, "clientRecords"),
      fetchCollection(db, "activityLogs"),
      fetchCollection(db, "uploadAssets"),
      fetchCollection(db, "albumProjects"),
      fetchCollection(db, "downloadJobs"),
      fetchCollection(db, "galleryDeletionJobs"),
      fetchCollection(db, "siteContent"),
      fetchCollection(db, "enquiryGuards"),
      fetchCollection(db, "notificationDispatches"),
      fetchCollection(db, "notificationDispatchLogs"),
      fetchCollection(db, "notifications"),
      fetchCollection(db, "deletionLogs"),
      fetchCollection(db, "adminReminders"),
    ]);

  const authUsers = await listAllAuthUsers(auth);
  const usersByUid = new Map(usersFs.map((u) => [u.id, u.data]));
  const clientsById = new Map(clients.map((c) => [c.id, c.data]));

  const authRows = [];
  const tierCounts = { PROTECT_PRODUCTION: 0, LIKELY_TEST: 0, UNCERTAIN_CLIENT: 0, UNCERTAIN: 0 };
  for (const user of authUsers) {
    const fs = usersByUid.get(user.uid) ?? {};
    const role = String(fs.role ?? "—");
    const email = user.email ?? String(fs.email ?? "");
    const name = String(fs.name ?? user.displayName ?? "");
    const phone = String(clientsById.get(user.uid)?.phone ?? "");
    const { tier, reasons } = classifyPortalAccount({ role, email, name, phone });
    tierCounts[tier] = (tierCounts[tier] ?? 0) + 1;
    authRows.push({
      tier,
      uid: user.uid,
      role,
      email,
      name,
      disabled: user.disabled ? "yes" : "no",
      signals: reasons.join(", "),
    });
  }

  const orphanAuth = authUsers.filter((u) => !usersByUid.has(u.uid)).map((u) => ({
    uid: u.uid,
    email: u.email ?? "",
  }));

  const fsOrphanUsers = usersFs.filter((u) => !authUsers.some((a) => a.uid === u.id));

  const eventRows = [];
  const pendingDownloadEvents = [];
  for (const event of events) {
    const d = event.data;
    const clientId = String(d.clientId ?? "");
    const client = clientsById.get(clientId);
    const [assetCount, selectionCount, albumProjectCount] = await Promise.all([
      countSubcollection(db, event.id, "assets"),
      countSubcollection(db, event.id, "selections"),
      db.collection("albumProjects").where("eventId", "==", event.id).count().get().then((s) => s.data().count),
    ]);
    const clientEmail = String(client?.email ?? "");
    const clientName = String(client?.name ?? "");
    const title = String(d.title ?? d.name ?? "—");
    let tier = "UNCERTAIN";
    const reasons = [];
    const clientClass = client
      ? classifyPortalAccount({
          role: "client",
          email: clientEmail,
          name: clientName,
          phone: String(client?.phone ?? ""),
        })
      : { tier: "UNCERTAIN", reasons: ["missing-client"] };
    if (clientClass.tier === "LIKELY_TEST") {
      tier = "LIKELY_TEST";
      reasons.push(...clientClass.reasons);
    } else if (/workflow|test gallery|disposable/i.test(title)) {
      tier = "LIKELY_TEST";
      reasons.push("event-title-pattern");
    }
    if (String(d.downloadPermissionStatus ?? "") === "pending") {
      pendingDownloadEvents.push({ eventId: event.id, title, clientName, clientEmail });
    }
    eventRows.push({
      tier,
      eventId: event.id,
      title,
      clientName,
      clientEmail,
      assets: assetCount,
      selections: selectionCount,
      albumProjects: albumProjectCount,
      created: fmtTs(d.createdAt),
      signals: reasons.join(", ") || "—",
    });
  }

  const clientRows = clients.map((c) => {
    const d = c.data;
    const email = String(d.email ?? "");
    const name = String(d.name ?? "");
    const { tier, reasons } = classifyPortalAccount({
      role: "client",
      email,
      name,
      phone: String(d.phone ?? ""),
    });
    const eventCount = events.filter((e) => String(e.data.clientId ?? "") === c.id).length;
    return {
      tier,
      clientId: c.id,
      name,
      email,
      status: String(d.status ?? "—"),
      events: eventCount,
      archived: d.archived === true ? "yes" : "no",
      signals: reasons.join(", "),
    };
  });

  const enquiryRows = enquiries.map((e) => {
    const { tier, reasons } = classifyEnquiry(e.data);
    return {
      tier,
      id: e.id,
      name: String(e.data.name ?? ""),
      email: String(e.data.email ?? ""),
      status: String(e.data.status ?? ""),
      created: fmtTs(e.data.createdAt),
      signals: reasons.join(", "),
    };
  });

  const referencedKeys = new Set();
  for (const row of uploadAssets) {
    const key = row.data.key;
    if (typeof key === "string") referencedKeys.add(key);
  }
  for (const event of events) {
    const assets = await db.collection("events").doc(event.id).collection("assets").get();
    for (const doc of assets.docs) {
      const key = doc.data().key;
      if (typeof key === "string") referencedKeys.add(key);
    }
    const albums = await db.collection("events").doc(event.id).collection("albums").get();
    for (const doc of albums.docs) {
      const key = doc.data().key;
      if (typeof key === "string") referencedKeys.add(key);
    }
  }
  for (const project of albumProjects) {
    const pages = await db.collection("albumProjects").doc(project.id).collection("pages").get();
    for (const doc of pages.docs) {
      const key = doc.data().key;
      if (typeof key === "string") referencedKeys.add(key);
    }
  }
  const galleryDoc = siteContent.find((d) => d.id === "portfolioGallery");
  if (galleryDoc?.data) {
    const state = galleryDoc.data;
    for (const slug of Object.keys(state)) {
      const cat = state[slug];
      if (!cat?.items) continue;
      for (const item of cat.items) {
        if (typeof item.key === "string") referencedKeys.add(item.key);
      }
    }
  }
  const coversDoc = siteContent.find((d) => d.id === "covers");
  if (coversDoc?.data) {
    for (const section of Object.values(coversDoc.data)) {
      if (section && typeof section === "object" && typeof section.key === "string") {
        referencedKeys.add(section.key);
      }
    }
  }

  let r2Summary = { totalObjects: 0, referenced: referencedKeys.size, orphanCandidates: [] };
  if (r2.client && r2.bucketName) {
    const allKeys = await listR2Keys(r2.client, r2.bucketName);
    const orphans = allKeys.filter((key) => !referencedKeys.has(key));
    r2Summary = {
      totalObjects: allKeys.length,
      referenced: referencedKeys.size,
      orphanCandidates: orphans.slice(0, 500),
      orphanTotal: orphans.length,
      truncated: orphans.length > 500,
    };
  }

  const likelyTestAuth = authRows.filter((r) => r.tier === "LIKELY_TEST");
  const uncertainClients = clientRows.filter((r) => r.tier === "UNCERTAIN_CLIENT");
  const likelyTestClients = clientRows.filter((r) => r.tier === "LIKELY_TEST");
  const likelyTestEvents = eventRows.filter((r) => r.tier === "LIKELY_TEST");
  const likelyTestEnquiries = enquiryRows.filter((r) => r.tier === "LIKELY_TEST");

  const lines = [];
  lines.push("# Production data cleanup — read-only audit");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push(`Firebase project: \`${projectId}\` (read-only; **no deletions performed**)`);
  lines.push(`R2 bucket: ${r2.bucketName ? `\`${r2.bucketName}\`` : "_not audited (credentials missing)_"}`);
  lines.push("");
  lines.push("## Classification legend");
  lines.push("");
  lines.push("| Tier | Meaning |");
  lines.push("| --- | --- |");
  lines.push("| **PROTECT_PRODUCTION** | Owner/staff accounts — never delete without explicit instruction |");
  lines.push("| **LIKELY_TEST** | Strong automated signals (test email domain, suite names, default test phone) |");
  lines.push("| **UNCERTAIN_CLIENT** | Real-looking client — **you must confirm** before any delete |");
  lines.push("| **UNCERTAIN** | Could be test or real (e.g. enquiries) — confirm manually |");
  lines.push("");
  lines.push("## Executive summary");
  lines.push("");
  lines.push(`| Store | Count |`);
  lines.push(`| --- | --- |`);
  lines.push(`| Firebase Auth users | ${authUsers.length} |`);
  lines.push(`| Firestore \`users\` | ${usersFs.length} |`);
  lines.push(`| Clients | ${clients.length} |`);
  lines.push(`| Events (galleries) | ${events.length} |`);
  lines.push(`| Upload asset index rows | ${uploadAssets.length} |`);
  lines.push(`| Album projects | ${albumProjects.length} |`);
  lines.push(`| Enquiries | ${enquiries.length} |`);
  lines.push(`| Admin notifications | ${adminNotices.length} |`);
  lines.push(`| Client portal notifications | ${portalNotices.length} |`);
  lines.push(`| Client archive records | ${clientRecords.length} |`);
  lines.push(`| Activity logs | ${activityLogs.length} |`);
  lines.push(`| Download jobs | ${downloadJobs.length} |`);
  lines.push(`| Gallery deletion jobs | ${deletionJobs.length} |`);
  lines.push(`| Enquiry guards | ${enquiryGuards.length} |`);
  lines.push(`| Notification dispatches / logs | ${notificationDispatches.length} / ${notificationDispatchLogs.length} |`);
  lines.push(`| Outbound \`notifications\` (email/WhatsApp queue) | ${outboundNotifications.length} |`);
  lines.push(`| \`deletionLogs\` | ${deletionLogs.length} |`);
  lines.push(`| \`adminReminders\` | ${adminReminders.length} |`);
  lines.push(`| Site content docs | ${siteContent.length} |`);
  lines.push("");
  lines.push("### Automated tier counts (Auth)");
  lines.push("");
  for (const [tier, count] of Object.entries(tierCounts)) {
    lines.push(`- ${tier}: ${count}`);
  }
  lines.push("");
  lines.push(`- Auth users without Firestore \`users\` doc: ${orphanAuth.length}`);
  lines.push(`- Firestore \`users\` without Auth account: ${fsOrphanUsers.length}`);
  lines.push(`- Events with pending download permission: ${pendingDownloadEvents.length}`);
  if (r2.client) {
    lines.push(`- R2 objects: ${r2Summary.totalObjects}; referenced keys in DB: ${r2Summary.referenced}; **orphan candidates**: ${r2Summary.orphanTotal}`);
  }
  lines.push("");
  lines.push("## Proposed deletions — LIKELY_TEST only (pending your approval)");
  lines.push("");
  lines.push("_Cascading deletes must use existing studio APIs (\`gallery-permanent-delete\`, \`deleteOwnedEventData\`, etc.) so R2 and subcollections stay consistent._");
  lines.push("");
  lines.push("### Auth + portal accounts (LIKELY_TEST)");
  lines.push("");
  lines.push(mdTable(likelyTestAuth));
  lines.push("### Clients (LIKELY_TEST)");
  lines.push("");
  lines.push(mdTable(likelyTestClients));
  lines.push("### Events linked to LIKELY_TEST clients or titles");
  lines.push("");
  lines.push(mdTable(likelyTestEvents));
  lines.push("### Enquiries (LIKELY_TEST)");
  lines.push("");
  lines.push(mdTable(likelyTestEnquiries));
  lines.push("");
  lines.push("## Manual review required — UNCERTAIN clients");
  lines.push("");
  lines.push("Mark each row **KEEP** or **DELETE** before cleanup.");
  lines.push("");
  lines.push(mdTable(uncertainClients));
  lines.push("");
  lines.push("## All Firebase Auth accounts");
  lines.push("");
  lines.push(mdTable(authRows));
  lines.push("");
  lines.push("## All clients");
  lines.push("");
  lines.push(mdTable(clientRows));
  lines.push("");
  lines.push("## All events");
  lines.push("");
  lines.push(mdTable(eventRows));
  lines.push("");
  lines.push("## Pending download permission requests");
  lines.push("");
  lines.push(mdTable(pendingDownloadEvents));
  lines.push("");
  lines.push("## All enquiries");
  lines.push("");
  lines.push(mdTable(enquiryRows));
  lines.push("");
  lines.push("## Notifications & jobs (inventory)");
  lines.push("");
  lines.push(`- Admin notifications: ${adminNotices.length} documents`);
  lines.push(`- Client portal notifications: ${portalNotices.length} documents`);
  lines.push(`- Activity logs: ${activityLogs.length} documents`);
  lines.push(`- Download jobs: ${downloadJobs.length} documents`);
  lines.push(`- Gallery deletion jobs: ${deletionJobs.length} documents`);
  lines.push(`- Client archive records (\`clientRecords\`): ${clientRecords.length} documents`);
  lines.push("");
  lines.push("## Site content (production — typically KEEP)");
  lines.push("");
  for (const doc of siteContent) {
    lines.push(`- \`siteContent/${doc.id}\``);
  }
  lines.push("");
  lines.push("## R2 orphan candidates (not referenced in Firestore inventory)");
  lines.push("");
  if (!r2.client) {
    lines.push(`_${r2.skipped}._`);
  } else if (!r2Summary.orphanTotal) {
    lines.push("_No orphan keys detected against current Firestore references._");
  } else {
    lines.push(`Total orphans: **${r2Summary.orphanTotal}**. Orphans may include in-progress uploads, multipart leftovers, or keys not yet indexed — confirm before delete.`);
    lines.push("");
    lines.push("```");
    for (const key of r2Summary.orphanCandidates) lines.push(key);
    if (r2Summary.truncated) lines.push("... truncated at 500 keys ...");
    lines.push("```");
  }
  lines.push("");
  lines.push("## Next step");
  lines.push("");
  lines.push("Reply with approval listing which tiers to delete (e.g. all **LIKELY_TEST**, plus named **UNCERTAIN** ids). Owner/staff accounts will not be removed unless you explicitly say otherwise.");

  const output = lines.join("\n");
  writeFileSync(OUT_PATH, output, "utf8");
  console.log(`Wrote ${OUT_PATH}`);
  console.log(
    JSON.stringify({
      projectId,
      authUsers: authUsers.length,
      clients: clients.length,
      events: events.length,
      likelyTestAuth: likelyTestAuth.length,
      likelyTestClients: likelyTestClients.length,
      likelyTestEvents: likelyTestEvents.length,
      uncertainClients: uncertainClients.length,
      r2Orphans: r2Summary.orphanTotal ?? null,
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});