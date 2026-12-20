import "server-only";

import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createAdminApp } from "./firebase-runtime";
import { lazyService } from "./lazy-service";

export const adminAuth: Auth = lazyService(() => getAuth(createAdminApp()));
export const adminDb: Firestore = lazyService(() => getFirestore(createAdminApp()));
