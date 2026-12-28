import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { AUTH_EMULATOR_HOST, clientFirebaseMode, FAKE_API_KEY, FAKE_APP_ID, FAKE_AUTH_DOMAIN, FAKE_MEASUREMENT_ID, FAKE_SENDER_ID, FAKE_STORAGE_BUCKET, FIRESTORE_EMULATOR_HOST, TEST_PROJECT_ID } from "./firebase-safety";

// Client SDK only. Do not import firebase-admin or service-account credentials here.

const STAFF_APP_NAME = "dusk-staff-portal";
const CLIENT_APP_NAME = "dusk-client-portal";

export type PortalAuthRole = "staff" | "client";

const authByRole = new Map<PortalAuthRole, Auth>();
let firestoreDb: Firestore | undefined;
let firestoreEmulatorConnected = false;

function portalAppName(role: PortalAuthRole) {
  return role === "staff" ? STAFF_APP_NAME : CLIENT_APP_NAME;
}

function readFirebaseConfig(): FirebaseOptions {
  const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  };
  const requiredConfig = [
    ["NEXT_PUBLIC_FIREBASE_API_KEY", firebaseConfig.apiKey],
    ["NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", firebaseConfig.authDomain],
    ["NEXT_PUBLIC_FIREBASE_PROJECT_ID", firebaseConfig.projectId],
    ["NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", firebaseConfig.storageBucket],
    ["NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID", firebaseConfig.messagingSenderId],
    ["NEXT_PUBLIC_FIREBASE_APP_ID", firebaseConfig.appId],
  ] as const;
  const missing = requiredConfig.filter(([, value]) => !value).map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Missing Firebase environment variables: ${missing.join(", ")}. Add them to .env.local.`,
    );
  }

  return {
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
    appId: firebaseConfig.appId,
    measurementId: firebaseConfig.measurementId,
  };
}

function assertClientEmulator(config: FirebaseOptions) {
  if (config.projectId !== TEST_PROJECT_ID) {
    throw new Error("Refusing to start: the client Firebase project is not dusk-dawn-test.");
  }
  if (config.apiKey !== FAKE_API_KEY) {
    throw new Error("Refusing to start: NEXT_PUBLIC_FIREBASE_API_KEY is not the isolated test value.");
  }
  if (config.authDomain !== FAKE_AUTH_DOMAIN) {
    throw new Error("Refusing to start: NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN is not the isolated test value.");
  }
  if (config.storageBucket !== FAKE_STORAGE_BUCKET) {
    throw new Error("Refusing to start: NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not the isolated test value.");
  }
  if (config.messagingSenderId !== FAKE_SENDER_ID) {
    throw new Error("Refusing to start: NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID is not the isolated test value.");
  }
  if (config.appId !== FAKE_APP_ID) {
    throw new Error("Refusing to start: NEXT_PUBLIC_FIREBASE_APP_ID is not the isolated test value.");
  }
  if (config.measurementId !== FAKE_MEASUREMENT_ID) {
    throw new Error("Refusing to start: NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID is not the isolated test value.");
  }
  if ((process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ?? "").trim() !== AUTH_EMULATOR_HOST) {
    throw new Error("Refusing to start: the client Auth emulator address is not local.");
  }
  if ((process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST ?? "").trim() !== FIRESTORE_EMULATOR_HOST) {
    throw new Error("Refusing to start: the client Firestore emulator address is not local.");
  }
}

function assertClientMode(mode: ReturnType<typeof clientFirebaseMode>, config: FirebaseOptions) {
  if (mode === "emulator") {
    assertClientEmulator(config);
  } else if (
    (process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ?? "").trim() ||
    (process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST ?? "").trim()
  ) {
    throw new Error("Refusing to start: client emulator hosts are set without the isolated test mode.");
  }
}

function getOrInitPortalApp(role: PortalAuthRole): FirebaseApp {
  const mode = clientFirebaseMode();
  const config = readFirebaseConfig();
  assertClientMode(mode, config);

  const name = portalAppName(role);
  const existing = getApps().find((app) => app.name === name);
  if (existing) {
    if (mode === "emulator" && existing.options.projectId !== TEST_PROJECT_ID) {
      throw new Error("Refusing to reuse a client Firebase app that is not dusk-dawn-test.");
    }
    return existing;
  }

  if (mode === "emulator") {
    const foreign = getApps().find((app) => app.options.projectId && app.options.projectId !== TEST_PROJECT_ID);
    if (foreign) {
      throw new Error("Refusing to reuse a client Firebase app that is not dusk-dawn-test.");
    }
  }

  return initializeApp(config, name);
}

function connectPortalAuthEmulator(auth: Auth) {
  const tagged = auth as Auth & { duskAuthEmulatorConnected?: boolean };
  if (tagged.duskAuthEmulatorConnected) return;
  connectAuthEmulator(auth, `http://${AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  tagged.duskAuthEmulatorConnected = true;
}

/** Staff and client portals each get their own Firebase Auth persistence so tabs do not replace one another. */
export function getPortalAuth(role: PortalAuthRole): Auth {
  const cached = authByRole.get(role);
  if (cached) return cached;

  const app = getOrInitPortalApp(role);
  const auth = getAuth(app);
  if (clientFirebaseMode() === "emulator") {
    connectPortalAuthEmulator(auth);
  }
  authByRole.set(role, auth);
  return auth;
}

/** Client portal auth (alias for backward compatibility). */
export function getClientAuth(): Auth {
  return getPortalAuth("client");
}

export function getClientFirestore(): Firestore {
  if (firestoreDb) return firestoreDb;
  const app = getOrInitPortalApp("client");
  const db = getFirestore(app);
  if (clientFirebaseMode() === "emulator" && !firestoreEmulatorConnected) {
    const [firestoreHost, firestorePort] = FIRESTORE_EMULATOR_HOST.split(":");
    connectFirestoreEmulator(db, firestoreHost, Number(firestorePort));
    firestoreEmulatorConnected = true;
  }
  firestoreDb = db;
  return db;
}