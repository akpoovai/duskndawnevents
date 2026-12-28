import { describe, expect, it, beforeEach } from "vitest";
import {
  firestoreDiagnosticsSnapshot,
  publishRequestFirestoreReads,
  resetFirestoreDiagnostics,
} from "../../app/lib/firestore-read-diagnostics";
import { recordFirestoreRead, runWithFirestoreRequestScope } from "../../app/lib/request-firestore-scope";

describe("firestore read diagnostics", () => {
  beforeEach(() => {
    resetFirestoreDiagnostics();
    process.env.DUSK_FIRESTORE_READ_DIAG = "1";
  });

  it("aggregates reads per route", async () => {
    await runWithFirestoreRequestScope(new Request("http://127.0.0.1/api/demo"), async () => {
      recordFirestoreRead("events.list", 12);
      publishRequestFirestoreReads();
    });
    const snapshot = firestoreDiagnosticsSnapshot();
    expect(snapshot.enabled).toBe(true);
    if (snapshot.enabled) {
      expect(snapshot.routes[0]?.path).toBe("/api/demo");
      expect(snapshot.routes[0]?.documents).toBe(12);
    }
  });
});