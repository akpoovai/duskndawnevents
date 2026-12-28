import "server-only";

import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, initializeFirestore, type Firestore } from "firebase-admin/firestore";
import { createAdminApp } from "./firebase-runtime";
import { lazyService } from "./lazy-service";

function openFirestore(): Firestore {
  const app = createAdminApp();
  try {
    return initializeFirestore(app, { preferRest: true });
  } catch {
    return getFirestore(app);
  }
}

export const adminAuth: Auth = lazyService(() => getAuth(createAdminApp()));
export const adminDb: Firestore = lazyService(() => openFirestore());
