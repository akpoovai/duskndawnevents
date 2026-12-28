import { generateKeyPairSync } from "node:crypto";
import { cert, getApp, getApps, initializeApp, type App, type Credential } from "firebase-admin/app";
import { FAKE_CLIENT_EMAIL, TEST_PROJECT_ID } from "./firebase-safety";
import { assertProductionIsolation, assertServerEmulator, firebaseRuntimeMode } from "./firebase-server-guard";

function isolatedCertificate(): Credential {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  return cert({
    projectId: TEST_PROJECT_ID,
    clientEmail: FAKE_CLIENT_EMAIL,
    privateKey,
  });
}

function isIsolatedCredential(credential: Credential | undefined): boolean {
  if (!credential || credential.constructor.name !== "ServiceAccountCredential") return false;
  const details = credential as Credential & { clientEmail?: string; projectId?: string; privateKey?: string };
  return details.clientEmail === FAKE_CLIENT_EMAIL
    && details.projectId === TEST_PROJECT_ID
    && details.privateKey !== process.env.FIREBASE_PRIVATE_KEY;
}

type AdminCredentials = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

function normalizePrivateKey(raw: string) {
  let privateKey = raw.trim();
  if ((privateKey.startsWith('"') && privateKey.endsWith('"')) || (privateKey.startsWith("'") && privateKey.endsWith("'"))) {
    privateKey = privateKey.slice(1, -1);
  }
  return privateKey.replace(/\\n/g, "\n").trim();
}

function readAdminCredentials(): AdminCredentials {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() ?? "";
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() ?? "";
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY ?? "");

  const missing = [
    ["FIREBASE_PROJECT_ID", projectId],
    ["FIREBASE_CLIENT_EMAIL", clientEmail],
    ["FIREBASE_PRIVATE_KEY", privateKey],
  ]
    .filter(([, value]) => value.length === 0)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Missing Firebase Admin environment variables: ${missing.join(", ")}. Add them to .env.local.`,
    );
  }

  return { projectId, clientEmail, privateKey };
}

export function createAdminApp(): App {
  const mode = firebaseRuntimeMode();
  if (mode === "emulator") {
    assertServerEmulator();
    const existing = getApps()[0];
    if (existing) {
      if (existing.options.projectId !== TEST_PROJECT_ID || !isIsolatedCredential(existing.options.credential)) {
        throw new Error("Refusing to reuse a Firebase app that is not the isolated test app.");
      }
      return existing;
    }
    return initializeApp({ projectId: TEST_PROJECT_ID, credential: isolatedCertificate() });
  }

  assertProductionIsolation();
  if (getApps().length > 0) return getApp();

  const credentials = readAdminCredentials();
  return initializeApp({
    credential: cert({
      projectId: credentials.projectId,
      clientEmail: credentials.clientEmail,
      privateKey: credentials.privateKey,
    }),
  });
}
