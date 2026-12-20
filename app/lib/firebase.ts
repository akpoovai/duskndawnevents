import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { AUTH_EMULATOR_HOST, clientFirebaseMode, FAKE_API_KEY, FAKE_APP_ID, FAKE_AUTH_DOMAIN, FAKE_MEASUREMENT_ID, FAKE_SENDER_ID, FAKE_STORAGE_BUCKET, FIRESTORE_EMULATOR_HOST, TEST_PROJECT_ID } from "./firebase-safety";

// Client SDK only. Do not import firebase-admin or service-account credentials here.

type ClientServices = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
};

let services: ClientServices | undefined;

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

function loadClient(): ClientServices {
  if (services) return services;
  const mode = clientFirebaseMode();
  const config = readFirebaseConfig();
  if (mode === "emulator") {
    assertClientEmulator(config);
  } else if (
    (process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ?? "").trim() ||
    (process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST ?? "").trim()
  ) {
    throw new Error("Refusing to start: client emulator hosts are set without the isolated test mode.");
  }

  const existing = getApps()[0];
  if (mode === "emulator" && existing && existing.options.projectId !== TEST_PROJECT_ID) {
    throw new Error("Refusing to reuse a client Firebase app that is not dusk-dawn-test.");
  }
  const app = existing ?? initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (mode === "emulator") {
    const [firestoreHost, firestorePort] = FIRESTORE_EMULATOR_HOST.split(":");
    connectAuthEmulator(auth, `http://${AUTH_EMULATOR_HOST}`, { disableWarnings: true });
    connectFirestoreEmulator(db, firestoreHost, Number(firestorePort));
  }
  services = { app, auth, db };
  return services;
}

export function getClientAuth(): Auth {
  return loadClient().auth;
}

export function getClientFirestore(): Firestore {
  return loadClient().db;
}
