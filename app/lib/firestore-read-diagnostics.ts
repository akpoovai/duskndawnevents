import "server-only";

import {
  consumeRequestFirestoreReads,
  firestoreDiagnosticsEnabled,
  type FirestoreReadRecord,
} from "./request-firestore-scope";

type RouteAggregate = {
  requests: number;
  documents: number;
  labels: Map<string, number>;
};

const byRoute = new Map<string, RouteAggregate>();
const recent: { at: number; path: string; total: number; reads: FirestoreReadRecord[] }[] = [];
const MAX_RECENT = 40;

export function publishRequestFirestoreReads() {
  if (!firestoreDiagnosticsEnabled()) return;
  const snapshot = consumeRequestFirestoreReads();
  if (!snapshot.path || snapshot.total === 0) return;

  const route = snapshot.path;
  const aggregate = byRoute.get(route) ?? { requests: 0, documents: 0, labels: new Map() };
  aggregate.requests += 1;
  aggregate.documents += snapshot.total;
  for (const row of snapshot.reads) {
    aggregate.labels.set(row.label, (aggregate.labels.get(row.label) ?? 0) + row.documents);
  }
  byRoute.set(route, aggregate);

  recent.unshift({ at: Date.now(), path: route, total: snapshot.total, reads: snapshot.reads });
  if (recent.length > MAX_RECENT) recent.length = MAX_RECENT;
}

export function firestoreDiagnosticsSnapshot() {
  if (!firestoreDiagnosticsEnabled()) {
    return { enabled: false as const };
  }
  const routes = [...byRoute.entries()]
    .map(([path, row]) => ({
      path,
      requests: row.requests,
      documents: row.documents,
      avgDocumentsPerRequest: row.requests > 0 ? Math.round(row.documents / row.requests) : 0,
      labels: [...row.labels.entries()]
        .map(([label, documents]) => ({ label, documents }))
        .sort((a, b) => b.documents - a.documents),
    }))
    .sort((a, b) => b.documents - a.documents);

  return {
    enabled: true as const,
    routes,
    recent: recent.map((row) => ({
      at: row.at,
      path: row.path,
      total: row.total,
      reads: row.reads,
    })),
  };
}

export function resetFirestoreDiagnostics() {
  byRoute.clear();
  recent.length = 0;
}