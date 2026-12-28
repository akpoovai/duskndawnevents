import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
type SessionCache = {
  uid: string;
  email: string;
  role: "owner" | "staff" | "client";
  name: string;
  status: "active";
  passwordChangeRequired?: boolean;
};

export type FirestoreReadRecord = {
  label: string;
  documents: number;
};

type RequestStore = {
  authHeader: string;
  path: string;
  session?: SessionCache;
  listEvents?: unknown[];
  eventById: Map<string, unknown>;
  reads: FirestoreReadRecord[];
};

const storage = new AsyncLocalStorage<RequestStore>();

export function firestoreDiagnosticsEnabled() {
  return process.env.NODE_ENV === "development" || process.env.DUSK_FIRESTORE_READ_DIAG === "1";
}

export function recordFirestoreRead(label: string, documents: number) {
  if (!firestoreDiagnosticsEnabled() || documents <= 0) return;
  const store = storage.getStore();
  if (!store) return;
  store.reads.push({ label, documents });
}

export function runWithFirestoreRequestScope<T>(request: Request, work: () => Promise<T>) {
  const authHeader = request.headers.get("authorization") ?? "";
  const path = (() => {
    try {
      return new URL(request.url).pathname;
    } catch {
      return "";
    }
  })();
  if (storage.getStore()) return work();
  return storage.run({ authHeader, path, eventById: new Map(), reads: [] }, work);
}

export function requestScopePath() {
  return storage.getStore()?.path ?? "";
}

export function consumeRequestFirestoreReads() {
  const store = storage.getStore();
  if (!store) return { path: "", reads: [] as FirestoreReadRecord[], total: 0 };
  const total = store.reads.reduce((sum, row) => sum + row.documents, 0);
  return { path: store.path, reads: [...store.reads], total };
}

export function cachedSession() {
  return storage.getStore()?.session;
}

export function setCachedSession(session: SessionCache) {
  const store = storage.getStore();
  if (!store || store.session) return;
  store.session = session;
}

export function cachedListEvents<T>() {
  return storage.getStore()?.listEvents as T[] | undefined;
}

export function setCachedListEvents(events: unknown[]) {
  const store = storage.getStore();
  if (!store) return;
  store.listEvents = events;
}

export function cachedEvent<T>(eventId: string) {
  return storage.getStore()?.eventById.get(eventId) as T | undefined;
}

export function setCachedEvent(eventId: string, event: unknown) {
  const store = storage.getStore();
  if (!store) return;
  store.eventById.set(eventId, event);
}